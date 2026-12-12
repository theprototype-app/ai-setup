"""Local speech-to-text (127.0.0.1:8606): OpenAI-style /v1/audio/transcriptions.
Models: gigaam-v4 (ru + en, punctuated), gigaam-v4-raw (same, lower case, no punctuation), whisper-large-v3-turbo (any language).
Models load on first use and unload after idle. Run with $VOICE_HOME/venvs/voice/bin/python."""
import os, sys, tempfile, threading, time, subprocess, wave
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.responses import JSONResponse, PlainTextResponse
import vcommon as vc

PORT = int(os.environ.get("VOICE_STT_PORT", "8606"))
SR = 16000
MAX_SECONDS = 20 * 60
CHUNK_S = 24.0  # GigaAM short-form limit is 30 s
WHISPER_REPO = os.environ.get("VOICE_WHISPER_REPO", "mlx-community/whisper-large-v3-turbo")
HOME_CACHE = os.path.join(tempfile.gettempdir(), "voice-stt")
os.makedirs(HOME_CACHE, mode=0o700, exist_ok=True)

app = FastAPI(title="voice stt", docs_url=None, redoc_url=None)
vc.add_cors(app)


def _load_gigaam():
    import gigaam, torch
    dev = os.environ.get("VOICE_GIGAAM_DEVICE") or ("mps" if torch.backends.mps.is_available() else "cpu")
    return gigaam.load_model("v4_rnnt", device=dev, fp16_encoder=False)


def _load_whisper():
    import mlx_whisper
    from mlx_whisper.transcribe import ModelHolder
    import mlx.core as mx
    ModelHolder.get_model(WHISPER_REPO, mx.float16)
    return True


def _unload_whisper(_):
    from mlx_whisper.transcribe import ModelHolder
    ModelHolder.model = None
    ModelHolder.model_path = None


ENG = {
    "gigaam": vc.Engine("gigaam-v4", _load_gigaam, idle_s=int(os.environ.get("VOICE_IDLE_GIGAAM_S", "900"))),
    "whisper": vc.Engine("whisper-large-v3-turbo", _load_whisper, _unload_whisper, idle_s=int(os.environ.get("VOICE_IDLE_WHISPER_S", "300"))),
}
MODELS = [
    {"id": "gigaam-v4", "engine": "gigaam", "head": "e2e", "languages": ["ru", "en"], "note": "GigaAM v4 RNN-T, punctuated text; best on real Russian speech"},
    {"id": "gigaam-v4-raw", "engine": "gigaam", "head": "raw", "languages": ["ru", "en"], "note": "same model, lower case without punctuation"},
    {"id": "whisper-large-v3-turbo", "engine": "whisper", "languages": ["auto"], "note": "Whisper large-v3-turbo (MLX), any language"},
]
ALIAS = {"whisper-1": "whisper-large-v3-turbo", "whisper": "whisper-large-v3-turbo", "gigaam": "gigaam-v4", "default": "gigaam-v4"}
DEFAULT = "gigaam-v4"
for m in MODELS:
    m["object"] = "model"
    m["type"] = "stt"
    m["owned_by"] = "local"
start_t = time.time()
vc.start_reaper()


def decode(raw):
    """Any audio container -> float32 mono 16 kHz. A 16 kHz wav/flac is read directly (saves ~100 ms of ffmpeg start); the rest goes through ffmpeg."""
    try:
        import io, soundfile as sf
        a, sr = sf.read(io.BytesIO(raw), dtype="float32", always_2d=True)
        if sr == SR and a.size:
            return np.ascontiguousarray(a.mean(axis=1))
    except Exception:
        pass
    p = subprocess.run(["ffmpeg", "-nostdin", "-loglevel", "error", "-i", "pipe:0", "-f", "f32le", "-ac", "1", "-ar", str(SR), "pipe:1"],
                       input=raw, capture_output=True, timeout=120)
    if p.returncode != 0 or not p.stdout:
        raise HTTPException(400, "could not decode the audio file")
    return np.frombuffer(p.stdout, dtype=np.float32)


def write_wav(a, path):
    with wave.open(path, "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes(vc.to_pcm16(a))


def split(a):
    """Windows of at most CHUNK_S, each cut at the quietest 100 ms in the last 4 s so words are not split."""
    n = int(CHUNK_S * SR)
    out, i = [], 0
    while len(a) - i > n:
        lo, hi = i + n - 4 * SR, i + n
        seg = np.abs(a[lo:hi])
        k = int(np.argmin(np.convolve(seg, np.ones(SR // 10) / (SR // 10), mode="valid")))
        cut = lo + k + SR // 20
        out.append(a[i:cut]); i = cut
    out.append(a[i:])
    return out


def run_gigaam(a, model, lang):
    m = ENG["gigaam"].get()
    head = model["head"]
    parts = []
    with ENG["gigaam"].run:
        for chunk in split(a):
            if len(chunk) < SR // 5:
                continue
            fd, path = tempfile.mkstemp(suffix=".wav", dir=HOME_CACHE)
            os.close(fd)
            try:
                write_wav(chunk, path)
                kw = {"language": lang} if lang in ("ru", "en") else {}
                r = m.transcribe(path, **kw)
                parts.append(r[head].text.strip())
            finally:
                os.unlink(path)
    ENG["gigaam"].touch()
    return " ".join(p for p in parts if p), None


def run_whisper(a, lang):
    import mlx_whisper
    ENG["whisper"].get()
    with ENG["whisper"].run:
        r = mlx_whisper.transcribe(a, path_or_hf_repo=WHISPER_REPO, language=lang or None, verbose=None, condition_on_previous_text=False)
    ENG["whisper"].touch()
    return r["text"].strip(), r


@app.get("/health")
def health():
    return {"ok": True, "service": "voice-stt", "uptime_s": round(time.time() - start_t), "rss_mb": vc.rss_mb(),
            "loaded": [e.name for e in vc.Engine.registry if e.loaded]}


@app.get("/v1/models")
def models():
    return {"object": "list", "default": DEFAULT, "data": [{k: v for k, v in m.items() if k != "head"} | {"loaded": ENG[m["engine"]].loaded} for m in MODELS]}


@app.get("/v1/models/{mid}")
def model_one(mid: str):
    for m in MODELS:
        if m["id"] == mid:
            return {k: v for k, v in m.items() if k != "head"}
    raise HTTPException(404, "unknown model")


@app.post("/v1/audio/transcriptions")
def transcribe(file: UploadFile = File(...), model: str = Form(DEFAULT), language: str = Form(""), response_format: str = Form("json"),
               prompt: str = Form(""), temperature: float = Form(0.0)):
    mid = ALIAS.get(model, model)
    spec = next((m for m in MODELS if m["id"] == mid), None)
    if spec is None:
        raise HTTPException(400, f"unknown model '{model}'; see /v1/models")
    if response_format not in ("json", "text", "verbose_json"):
        raise HTTPException(400, "response_format must be json, text or verbose_json")
    raw = file.file.read(vc.MAX_UPLOAD + 1)
    if len(raw) > vc.MAX_UPLOAD:
        raise HTTPException(413, "file too large")
    a = decode(raw)
    dur = len(a) / SR
    if dur > MAX_SECONDS:
        raise HTTPException(413, "audio longer than 20 minutes")
    lang = language.strip().lower()[:2] or None
    t0 = time.perf_counter()
    if spec["engine"] == "gigaam":
        text, extra = run_gigaam(a, spec, lang)
        used = lang or ("ru" if any("Ѐ" <= c <= "ӿ" for c in text) else "en")
    else:
        text, extra = run_whisper(a, lang)
        used = (extra or {}).get("language", lang)
    ms = round((time.perf_counter() - t0) * 1000)
    hdr = {"X-Elapsed-Ms": str(ms), "X-Voice-Model": mid}
    if response_format == "text":
        return PlainTextResponse(text + "\n", headers=hdr)
    if response_format == "verbose_json":
        segs = [{"id": i, "start": s["start"], "end": s["end"], "text": s["text"]} for i, s in enumerate((extra or {}).get("segments", []))]
        return JSONResponse({"task": "transcribe", "language": used, "duration": round(dur, 2), "text": text, "segments": segs, "model": mid}, headers=hdr)
    return JSONResponse({"text": text}, headers=hdr)


@app.post("/admin/unload")
def admin_unload(keep: str = ""):
    """Drop every loaded model except the engines named in `keep` (comma separated)."""
    k = {x.strip() for x in keep.split(",") if x.strip()}
    return {"unloaded": [e.name for e in vc.Engine.registry if e.name not in k and e.unload()]}


@app.post("/admin/warm")
def admin_warm(model: str = DEFAULT):
    spec = next((m for m in MODELS if m["id"] == ALIAS.get(model, model)), None)
    if spec is None:
        raise HTTPException(400, "unknown model")
    t0 = time.perf_counter()
    ENG[spec["engine"]].get()
    return {"warmed": spec["id"], "seconds": round(time.perf_counter() - t0, 2)}


if __name__ == "__main__":
    import uvicorn
    vc.write_pidfile("voice-stt")
    uvicorn.run(app, host="127.0.0.1", port=PORT, log_level="warning", access_log=False)
