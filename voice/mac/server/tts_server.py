"""Local text-to-speech (127.0.0.1:8607): ONE OpenAI-style /v1/audio/speech where "model" picks the engine.
  kokoro        English (US/UK voices), Kokoro-82M MLX
  piper-irina   Russian,  piper-dmitri Russian,  piper-lessac English   (Piper runs as its own process: its own HTTP server, 127.0.0.1:8608)
  qwen3-tts     Russian + English, Qwen3-TTS 1.7B MLX, streaming; loads on first use, unloads after idle
Also GET /v1/models and GET /v1/voices (for a settings dropdown). Run with $VOICE_HOME/venvs/voice/bin/python."""
import http.client, json, os, queue, sys, threading, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from fastapi import FastAPI, HTTPException
from fastapi.concurrency import run_in_threadpool
from starlette.background import BackgroundTask
from fastapi.responses import JSONResponse, Response, StreamingResponse
from pydantic import BaseModel
import vcommon as vc

PORT = int(os.environ.get("VOICE_TTS_PORT", "8607"))
PIPER_PORT = int(os.environ.get("VOICE_PIPER_PORT", "8608"))
KOKORO_REPO = "mlx-community/Kokoro-82M-bf16"
QWEN_REPO = os.environ.get("VOICE_QWEN_REPO", "mlx-community/Qwen3-TTS-12Hz-1.7B-CustomVoice-bf16")
OUT_SR = 24000  # OpenAI's pcm format

app = FastAPI(title="voice tts", docs_url=None, redoc_url=None)
vc.add_cors(app)


def _mlx_load(repo):
    from mlx_audio.tts.utils import load_model
    return lambda: load_model(repo)


ENG = {
    "kokoro": vc.Engine("kokoro", _mlx_load(KOKORO_REPO), idle_s=int(os.environ.get("VOICE_IDLE_KOKORO_S", "900"))),
    "qwen3-tts": vc.Engine("qwen3-tts", _mlx_load(QWEN_REPO), idle_s=int(os.environ.get("VOICE_IDLE_QWEN_S", "300"))),
}
KOKORO_VOICES = ["af_heart", "af_bella", "af_nicole", "af_sarah", "af_sky", "af_alloy", "af_aoede", "af_jessica", "af_kore", "af_nova", "af_river",
                 "am_adam", "am_echo", "am_eric", "am_liam", "am_michael", "am_onyx", "am_puck", "am_fenrir", "am_santa",
                 "bf_alice", "bf_emma", "bf_isabella", "bf_lily", "bm_daniel", "bm_fable", "bm_george", "bm_lewis"]
QWEN_VOICES = ["ryan", "aiden", "eric", "dylan", "serena", "vivian", "uncle_fu", "ono_anna", "sohee"]
MODELS = {
    "kokoro": dict(languages=["en"], voices=KOKORO_VOICES, default_voice="af_heart", streaming=True, speed=True, note="Kokoro-82M, English only, very fast"),
    "piper-irina": dict(languages=["ru"], voices=["irina"], default_voice="irina", streaming=False, speed=True, note="Piper irina, Russian, instant, plainer"),
    "piper-dmitri": dict(languages=["ru"], voices=["dmitri"], default_voice="dmitri", streaming=False, speed=True, note="Piper dmitri, Russian (male)"),
    "piper-lessac": dict(languages=["en"], voices=["lessac"], default_voice="lessac", streaming=False, speed=True, note="Piper lessac, English"),
    "qwen3-tts": dict(languages=["ru", "en"], voices=QWEN_VOICES, default_voice="ryan", streaming=True, speed=False, note="Qwen3-TTS 1.7B, most natural, 5 GB while loaded"),
}
AUTO = {"ru": "piper-irina", "en": "kokoro"}
ALIAS = {"tts-1": "auto", "tts-1-hd": "auto", "auto": "auto", "default": "auto", "piper": "piper-irina", "qwen": "qwen3-tts", "qwen3": "qwen3-tts"}
start_t = time.time()
vc.start_reaper()


class Speech(BaseModel):
    model: str = "auto"
    input: str
    voice: str = ""
    response_format: str = "wav"
    speed: float = 1.0
    language: str = ""   # extension: "ru" / "en"; empty = by the script of the text
    stream: bool = False  # extension: stream a wav (open-ended header) while it is generated


def detect(text):
    cyr = sum(1 for c in text if "Ѐ" <= c <= "ӿ")
    lat = sum(1 for c in text if c.isascii() and c.isalpha())
    return "ru" if cyr > lat else "en"


class Feed:
    """Chunks of one reply. The engine runs in its own worker thread (holding eng.run there) and hands chunks over through a
    queue, so the HTTP side never holds an engine lock: a client that leaves mid-reply cannot jam the engine. close() stops
    the worker; without a reader it stops by itself after 20 s."""
    DONE = object()

    def __init__(self, eng, make):
        self.q, self.cancel = queue.Queue(maxsize=16), threading.Event()
        threading.Thread(target=self._work, args=(eng, make), daemon=True, name="tts-" + eng.name).start()

    def _put(self, x):
        t0 = time.time()
        while not self.cancel.is_set() and time.time() - t0 < 20:
            try:
                self.q.put(x, timeout=0.25)
                return True
            except queue.Full:
                pass
        return False

    def _work(self, eng, make):
        with eng.run:
            try:
                if self.cancel.is_set():
                    return
                for item in make():
                    if self.cancel.is_set() or not self._put(item):
                        break
            except BaseException as e:  # noqa: BLE001 - handed to the reader
                self._put(e)
            finally:
                self._put(Feed.DONE)

    def next(self):
        x = self.q.get(timeout=180)
        if x is Feed.DONE:
            return None
        if isinstance(x, BaseException):
            raise x
        return x

    def close(self):
        self.cancel.set()


class IterFeed:
    def __init__(self, it):
        self.it = it

    def next(self):
        return next(self.it, None)

    def close(self):
        self.it.close()


def gen_kokoro(text, voice, speed):
    eng = ENG["kokoro"]
    lang = "b" if voice[:1] == "b" else "a"
    return Feed(eng, lambda: _kokoro(eng, text, voice, speed, lang))


def _kokoro(eng, text, voice, speed, lang):
    m = eng.get()
    for r in m.generate(text=text, voice=voice, speed=speed, lang_code=lang):
        eng.touch()
        yield getattr(r, "sample_rate", None) or 24000, np.array(r.audio, dtype=np.float32).reshape(-1)


def gen_qwen(text, voice, lang):
    eng = ENG["qwen3-tts"]
    return Feed(eng, lambda: _qwen(eng, text, voice, lang))


def _qwen(eng, text, voice, lang):
    m = eng.get()
    for r in m.generate(text=text, voice=voice, lang_code="russian" if lang == "ru" else "english", stream=True, streaming_interval=0.32):
        eng.touch()
        yield getattr(r, "sample_rate", None) or getattr(m, "sample_rate", 24000), np.array(r.audio, dtype=np.float32).reshape(-1)


# Piper's own HTTP server (python -m piper_tts.http_server, one process on 127.0.0.1:8608) loads voices by model file name.
PIPER_FILES = {"irina": "ru_RU-irina-medium", "dmitri": "ru_RU-dmitri-medium", "lessac": "en_US-lessac-medium"}


def gen_piper(text, voice, speed):
    """POST /synthesize to Piper's own server: JSON {voice, text, length_scale}, answer = one complete WAV. All three voices
    have length_scale 1.0, so speed s is length_scale 1/s. The WAV is cut into short pieces so the audio pipeline is unchanged."""
    import io, wave
    try:
        c = http.client.HTTPConnection("127.0.0.1", PIPER_PORT, timeout=60)
        c.request("POST", "/synthesize", json.dumps({"voice": PIPER_FILES.get(voice, voice), "text": text, "length_scale": 1.0 / max(speed, 0.25)}),
                  {"Content-Type": "application/json"})
        r = c.getresponse()
        body = r.read() if r.status == 200 else b""
        status = r.status
        c.close()
    except OSError:
        raise HTTPException(503, "the Piper service (voice-piper, port %d) is not running" % PIPER_PORT)
    if status != 200:
        raise HTTPException(502, "piper refused the request")
    with wave.open(io.BytesIO(body), "rb") as w:
        sr, n = w.getframerate(), w.getnframes()
        while True:
            b = w.readframes(8192)
            if not b:
                break
            yield sr, np.frombuffer(b, dtype="<i2").astype(np.float32) / 32768.0


def pick(req):
    text = req.input.strip()
    if not text:
        raise HTTPException(400, "input is empty")
    if len(text) > vc.MAX_TEXT:
        raise HTTPException(400, "input is longer than %d characters" % vc.MAX_TEXT)
    lang = (req.language or "").strip().lower()[:2] or detect(text)
    mid = ALIAS.get(req.model, req.model)
    if mid == "auto":
        mid = AUTO.get(lang, "qwen3-tts")
    if mid not in MODELS:
        raise HTTPException(400, "unknown model '%s'; see /v1/models" % req.model)
    spec = MODELS[mid]
    voice = req.voice if req.voice in spec["voices"] else spec["default_voice"]
    return mid, voice, lang if lang in spec["languages"] else spec["languages"][0], text


def chunks_for(mid, voice, lang, text, speed):
    if mid == "kokoro":
        return gen_kokoro(text, voice, speed)
    if mid == "qwen3-tts":
        return gen_qwen(text, voice, lang)
    return IterFeed(gen_piper(text, voice, speed))


@app.post("/v1/audio/speech")
def speech(req: Speech):
    fmt = req.response_format.lower()
    if fmt not in vc.MIME:
        raise HTTPException(400, "response_format must be one of " + ", ".join(vc.MIME))
    mid, voice, lang, text = pick(req)
    speed = min(max(req.speed, 0.5), 2.0)
    feed = chunks_for(mid, voice, lang, text, speed)
    hdr = {"X-Voice-Model": mid, "Cache-Control": "no-store"}
    try:
        first = feed.next()  # engine errors become a status code, not a broken stream
    except BaseException:
        feed.close()
        raise
    if first is None:
        feed.close()
        raise HTTPException(500, "no audio was produced")
    if fmt == "pcm" or (fmt == "wav" and req.stream):
        def nxt():
            try:
                return feed.next()
            except BaseException:
                return None

        async def body():
            try:
                if fmt == "wav":
                    yield vc.wav_header(first[0])
                item = first
                while item is not None:
                    yield vc.to_pcm16(item[1] if fmt == "wav" else vc.resample(item[1], item[0], OUT_SR))
                    item = await run_in_threadpool(nxt)
            finally:
                feed.close()  # also runs when the client leaves mid-reply (the task is cancelled)
        hdr["X-Sample-Rate"] = str(first[0] if fmt == "wav" else OUT_SR)
        return StreamingResponse(body(), media_type=vc.MIME[fmt] + (";rate=%d" % OUT_SR if fmt == "pcm" else ""), headers=hdr, background=BackgroundTask(feed.close))
    parts, sr = [first[1]], first[0]
    try:
        while True:
            item = feed.next()
            if item is None:
                break
            parts.append(item[1])
    finally:
        feed.close()
    pcm = vc.to_pcm16(np.concatenate(parts))
    hdr["X-Sample-Rate"] = str(sr)
    if fmt == "wav":
        data = vc.wav_header(sr, len(pcm)) + pcm
    else:
        data = vc.ffmpeg_encode(pcm, sr, fmt)
    return Response(data, media_type=vc.MIME[fmt], headers=hdr)


def _model_json(mid):
    s = MODELS[mid]
    return {"id": mid, "object": "model", "type": "tts", "owned_by": "local", "languages": s["languages"], "voices": s["voices"],
            "default_voice": s["default_voice"], "streaming": s["streaming"], "speed": s["speed"], "note": s["note"],
            "loaded": bool(ENG[mid].loaded) if mid in ENG else None}


@app.get("/health")
def health():
    piper = None
    try:
        c = http.client.HTTPConnection("127.0.0.1", PIPER_PORT, timeout=2); c.request("GET", "/health"); piper = c.getresponse().status == 200; c.close()
    except OSError:
        piper = False
    return {"ok": True, "service": "voice-tts", "uptime_s": round(time.time() - start_t), "rss_mb": vc.rss_mb(), "piper_up": piper,
            "loaded": [e.name for e in vc.Engine.registry if e.loaded]}


@app.get("/v1/models")
def models():
    return {"object": "list", "default": "auto", "auto": AUTO, "data": [_model_json(m) for m in MODELS]}


@app.get("/v1/voices")
@app.get("/v1/audio/voices")
def voices(model: str = ""):
    ms = [m for m in MODELS if not model or ALIAS.get(model, model) == m]
    if not ms:
        raise HTTPException(404, "unknown model")
    return {"voices": [{"id": v, "model": m, "languages": MODELS[m]["languages"]} for m in ms for v in MODELS[m]["voices"]]}


@app.post("/admin/unload")
def admin_unload(keep: str = ""):
    """Drop every loaded model except the engines named in `keep` (comma separated)."""
    k = {x.strip() for x in keep.split(",") if x.strip()}
    return {"unloaded": [e.name for e in vc.Engine.registry if e.name not in k and e.unload()]}


def _drain(feed):
    try:
        while feed.next() is not None:
            pass
    finally:
        feed.close()


@app.post("/admin/warm")
def admin_warm(model: str = "qwen3-tts"):
    """Load the model and pay its first-call cost (Qwen compiles per language) so the first spoken reply is fast."""
    mid = ALIAS.get(model, model)
    t0 = time.perf_counter()
    if mid == "qwen3-tts":
        for lang, txt in (("ru", "Привет."), ("en", "Hello.")):
            _drain(gen_qwen(txt, "ryan", lang))
    elif mid == "kokoro":
        _drain(gen_kokoro("Hello.", "af_heart", 1.0))
    elif mid in MODELS:
        pass  # piper is resident in its own process
    else:
        raise HTTPException(400, "unknown model")
    return {"warmed": mid, "seconds": round(time.perf_counter() - t0, 2)}


if __name__ == "__main__":
    import uvicorn
    vc.write_pidfile("voice-tts")
    uvicorn.run(app, host="127.0.0.1", port=PORT, log_level="warning", access_log=False)
