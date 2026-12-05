#!/bin/sh
# Create the Piper wrapper (piper_server.py) on THIS machine. Run once after installing piper-tts:
#   VOICE_HOME=... sh make-piper-server.sh
# Why a script and not a file: the wrapper imports Piper (piper-tts, GPL-3.0-or-later). This repository is MIT and holds no
# GPL code, so the wrapper is written on your machine at install time, next to your own piper-tts install, and is not
# distributed from here. The HTTP contract it serves is documented in voice/README.md ("Piper wrapper contract").
set -e
here=$(cd "$(dirname "$0")" && pwd)
out=${1:-$here/piper_server.py}
cat > "$out" <<'PYEOF'
# Generated on this machine by make-piper-server.sh. Imports piper-tts (GPL-3.0-or-later): keep this file local, do not redistribute.
"""Piper server (127.0.0.1:8608). Separate process on purpose: Piper's code is GPL-3.0, so nothing of it is
imported by the other services or copied into any app; the TTS front (tts_server.py) only talks HTTP to this.
POST /synth {"voice": "irina", "text": "...", "speed": 1.0}  ->  chunked raw PCM s16le mono, one chunk per sentence,
header X-Sample-Rate.  GET /voices, GET /health.  Run with $VOICE_HOME/venvs/voice-tts/bin/python (stdlib + piper_tts)."""
import json, os, sys, threading, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

PORT = int(os.environ.get("VOICE_PIPER_PORT", "8608"))
HOME_DIR = os.path.abspath(os.path.expanduser(os.environ.get("VOICE_HOME") or os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")))
DIR = os.path.expanduser(os.environ.get("VOICE_PIPER_DIR") or os.path.join(HOME_DIR, "models", "piper"))
VOICES = {  # short name -> (file stem, language)
    "irina": ("ru_RU-irina-medium", "ru"),
    "dmitri": ("ru_RU-dmitri-medium", "ru"),
    "lessac": ("en_US-lessac-medium", "en"),
}
_loaded, _lock, _t0 = {}, threading.Lock(), time.time()
_run = threading.Lock()  # one synthesis at a time keeps latency predictable on a busy Mac


def voice(name):
    with _lock:
        if name not in _loaded:
            from piper_tts import PiperVoice
            _loaded[name] = PiperVoice.load(os.path.join(DIR, VOICES[name][0] + ".onnx"))
        return _loaded[name]


class H(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, *a):  # never log request text
        pass

    def _json(self, code, obj):
        b = json.dumps(obj).encode()
        self.send_response(code); self.send_header("Content-Type", "application/json"); self.send_header("Content-Length", str(len(b))); self.end_headers(); self.wfile.write(b)

    def do_GET(self):
        if self.path == "/health":
            return self._json(200, {"ok": True, "service": "voice-piper", "uptime_s": round(time.time() - _t0), "loaded": sorted(_loaded)})
        if self.path == "/voices":
            return self._json(200, {"voices": [{"id": k, "language": v[1], "file": v[0]} for k, v in VOICES.items() if os.path.exists(os.path.join(DIR, v[0] + ".onnx"))]})
        self._json(404, {"error": "not found"})

    def do_POST(self):
        if self.path != "/synth":
            return self._json(404, {"error": "not found"})
        try:
            n = int(self.headers.get("Content-Length", "0"))
            if n <= 0 or n > 65536:
                return self._json(400, {"error": "bad body"})
            req = json.loads(self.rfile.read(n))
            name, text = req.get("voice", "irina"), str(req.get("text", ""))
            speed = min(max(float(req.get("speed", 1.0)), 0.5), 2.0)
            if name not in VOICES or not text.strip() or len(text) > 4096:
                return self._json(400, {"error": "unknown voice or bad text"})
            from piper_tts import SynthesisConfig
            v = voice(name)
            cfg = SynthesisConfig(length_scale=(v.config.length_scale or 1.0) / speed)
        except Exception as e:
            return self._json(400, {"error": type(e).__name__})
        self.send_response(200)
        self.send_header("Content-Type", "audio/L16")
        self.send_header("X-Sample-Rate", str(v.config.sample_rate))
        self.send_header("Transfer-Encoding", "chunked")
        self.end_headers()
        try:
            with _run:
                for ch in v.synthesize(text, syn_config=cfg):
                    b = ch.audio_int16_bytes
                    self.wfile.write(b"%x\r\n" % len(b) + b + b"\r\n")
                    self.wfile.flush()
            self.wfile.write(b"0\r\n\r\n")
        except (BrokenPipeError, ConnectionResetError):
            pass


def _pidfile(name):
    import atexit, signal
    path = os.path.join(HOME_DIR, "run", "%s.pid" % name)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    open(path, "w").write(str(os.getpid()))
    def rm(*_):
        try:
            if open(path).read().strip() == str(os.getpid()):
                os.unlink(path)
        except OSError:
            pass
    atexit.register(rm)
    signal.signal(signal.SIGTERM, lambda *a: (rm(), os._exit(0)))


if __name__ == "__main__":
    _pidfile("voice-piper")
    ThreadingHTTPServer.daemon_threads = True
    srv = ThreadingHTTPServer(("127.0.0.1", PORT), H)
    for n in VOICES:  # small (60 MB each), keep resident
        try:
            voice(n)
        except Exception as e:
            print("voice", n, "not loaded:", type(e).__name__, file=sys.stderr)
    srv.serve_forever()
PYEOF
chmod 644 "$out"
echo "wrote $out"
