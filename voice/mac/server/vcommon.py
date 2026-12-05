"""Shared bits of the local voice services (stt 8606, tts 8607): CORS, idle unloading, audio helpers.
Everything binds 127.0.0.1 only. No request text or audio is ever logged."""
import gc, io, os, struct, subprocess, threading, time

# The folder that holds run/ (pid files), logs/, models/piper and the voice server folder itself.
VOICE_HOME = os.path.abspath(os.path.expanduser(os.environ.get("VOICE_HOME") or os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")))

# Which web pages may call the services. Default: the app and local dev pages (any port) only, so no other page you open can
# drive your voice services. VOICE_ALLOW_ORIGINS is the WHOLE list when set (comma-separated origins; "host:*" = any port;
# "*" = any page, only if you mean it).
DEFAULT_ORIGINS = ("https://theprototype.app,http://localhost:*,https://localhost:*,"
                   "http://127.0.0.1:*,https://127.0.0.1:*")
ORIGINS = os.environ.get("VOICE_ALLOW_ORIGINS", "").strip() or DEFAULT_ORIGINS
_ALLOWED = [o.strip().rstrip("/") for o in ORIGINS.split(",") if o.strip()]
MAX_UPLOAD = 60 * 1024 * 1024
MAX_TEXT = 4096


def origin_allowed(origin):
    """No Origin header (curl, a program on this computer) is allowed; a browser page must be on the list."""
    if not origin:
        return True
    for o in _ALLOWED:
        if o == "*" or origin == o:
            return True
        if o.endswith(":*") and origin.startswith(o[:-1]) and origin[len(o) - 1:].isdigit():
            return True
        if o.endswith(":*") and origin == o[:-2]:
            return True
    return False


def cors_headers(origin, req_headers=""):
    """Headers for a browser tab on another origin (public page -> 127.0.0.1 needs Allow-Private-Network)."""
    if not origin or not origin_allowed(origin):
        return {}
    h = {
        "Access-Control-Allow-Origin": "*" if "*" in _ALLOWED else origin,
        "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
        "Access-Control-Allow-Headers": req_headers or "authorization, content-type",
        "Access-Control-Allow-Private-Network": "true",
        "Access-Control-Expose-Headers": "X-Sample-Rate, X-Voice-Model, X-Elapsed-Ms",
        "Access-Control-Max-Age": "600",
        "Vary": "Origin, Access-Control-Request-Headers",
    }
    return h


def add_cors(app):
    from starlette.requests import Request
    from starlette.responses import Response

    @app.middleware("http")
    async def _cors(request: Request, call_next):
        origin = request.headers.get("origin", "")
        if not origin_allowed(origin):  # a page that is not on the list: refuse before any work, not only hide the answer
            return Response(status_code=403, content="origin not allowed")
        extra = cors_headers(origin, request.headers.get("access-control-request-headers", ""))
        if request.method == "OPTIONS":
            return Response(status_code=204, headers=extra)
        resp = await call_next(request)
        for k, v in extra.items():
            resp.headers[k] = v
        return resp


class Engine:
    """A lazily loaded model that is dropped after `idle_s` without a request (0 = never)."""

    registry = []

    def __init__(self, name, loader, unloader=None, idle_s=300):
        self.name, self.loader, self.unloader, self.idle_s = name, loader, unloader, idle_s
        self.obj = None
        self.last = 0.0
        self.load_s = None
        self.lock = threading.RLock()  # load / unload (always taken and released in one thread)
        self.run = threading.Lock()    # one generation at a time on this engine; a plain Lock because a streamed reply that the
                                       # client abandoned is closed by the garbage collector in another thread, which may release it
        Engine.registry.append(self)

    def get(self):
        with self.lock:
            if self.obj is None:
                t0 = time.perf_counter()
                self.obj = self.loader()
                self.load_s = round(time.perf_counter() - t0, 2)
            self.last = time.time()
            return self.obj

    def touch(self):
        self.last = time.time()

    def unload(self):
        with self.lock:
            if self.obj is None:
                return False
            if self.unloader:
                try:
                    self.unloader(self.obj)
                except Exception:
                    pass
            self.obj = None
            gc.collect()
            _free_gpu()
            return True

    @property
    def loaded(self):
        return self.obj is not None


def _free_gpu():
    try:
        import mlx.core as mx
        mx.clear_cache()
    except Exception:
        pass
    try:
        import torch
        if torch.backends.mps.is_available():
            torch.mps.empty_cache()
    except Exception:
        pass


def start_reaper():
    def loop():
        while True:
            time.sleep(15)
            now = time.time()
            for e in Engine.registry:
                if e.loaded and e.idle_s and now - e.last > e.idle_s and e.run.acquire(blocking=False):
                    try:
                        if now - e.last > e.idle_s:
                            e.unload()
                    finally:
                        e.run.release()
    threading.Thread(target=loop, daemon=True, name="idle-reaper").start()


def rss_mb():
    try:
        out = subprocess.run(["/bin/ps", "-o", "rss=", "-p", str(os.getpid())], capture_output=True, text=True, timeout=3).stdout
        return round(int(out.strip()) / 1024)
    except Exception:
        return None


def wav_header(sr, nbytes=0xFFFFFFFF, ch=1):
    """44-byte PCM16 WAV header; nbytes=0xFFFFFFFF means 'open ended' (streamed)."""
    data = 0xFFFFFFFF if nbytes == 0xFFFFFFFF else nbytes
    riff = 0xFFFFFFFF if nbytes == 0xFFFFFFFF else 36 + nbytes
    return b"RIFF" + struct.pack("<I", riff) + b"WAVEfmt " + struct.pack("<IHHIIHH", 16, 1, ch, sr, sr * ch * 2, ch * 2, 16) + b"data" + struct.pack("<I", data)


def to_pcm16(a):
    import numpy as np
    a = np.asarray(a, dtype=np.float32).reshape(-1)
    return (np.clip(a, -1.0, 1.0) * 32767.0).astype("<i2").tobytes()


def resample(a, src, dst):
    import numpy as np
    a = np.asarray(a, dtype=np.float32).reshape(-1)
    if src == dst or a.size == 0:
        return a
    n = int(round(a.size * dst / src))
    return np.interp(np.linspace(0, a.size - 1, n), np.arange(a.size), a).astype(np.float32)


def ffmpeg_encode(pcm16, sr, fmt):
    """pcm16 bytes -> mp3 / opus (ogg) / aac (adts) / flac bytes through ffmpeg."""
    args = {
        "mp3": ["-f", "mp3", "-b:a", "96k"],
        "opus": ["-f", "ogg", "-c:a", "libopus", "-b:a", "48k"],
        "aac": ["-f", "adts", "-c:a", "aac", "-b:a", "96k"],
        "flac": ["-f", "flac"],
    }[fmt]
    p = subprocess.run(["ffmpeg", "-nostdin", "-loglevel", "error", "-f", "s16le", "-ar", str(sr), "-ac", "1", "-i", "-"] + args + ["-"],
                       input=pcm16, capture_output=True, timeout=60)
    if p.returncode != 0:
        raise RuntimeError("ffmpeg failed")
    return p.stdout


def write_pidfile(name):
    """$VOICE_HOME/run/<name>.pid, so a status script can see a launchd-managed service like any other."""
    import atexit, signal
    path = os.path.join(VOICE_HOME, "run", "%s.pid" % name)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w") as f:
        f.write(str(os.getpid()))
    def rm(*_):
        try:
            if open(path).read().strip() == str(os.getpid()):
                os.unlink(path)
        except OSError:
            pass
    atexit.register(rm)
    signal.signal(signal.SIGTERM, lambda *a: (rm(), os._exit(0)))


MIME = {"wav": "audio/wav", "mp3": "audio/mpeg", "opus": "audio/ogg", "aac": "audio/aac", "flac": "audio/flac", "pcm": "audio/L16"}
