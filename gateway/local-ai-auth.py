#!/usr/bin/env python3
"""local-ai-auth: a small key and allow-list proxy for one or more model servers.

Caddy proxies GET /v1/models and POST /v1/chat/completions here (127.0.0.1 only) with X-Client-IP. Each call needs
"Authorization: Bearer <key>".

Keys: several named keys in a keys file (default ~/.config/local-ai/keys.json, mode 600), made with gateway-keys.py.
The file holds only the SHA-256 of each key, so reading it does not give a key; each client has its own key and one
can be replaced or removed without touching the others. The old single key file (~/.config/local-ai/key, mode 600)
is still accepted, as the key named "legacy". Both files are re-read when they change. Compares are constant-time.
Failed keys are rate-limited per client IP: 5 in 5 minutes -> 429 for 15 minutes.

Models: a models file (default ~/.config/local-ai/models.json) lists each model id and the local server that serves
it: {"models": [{"id": "EXACT-MODEL-ID", "upstream": "127.0.0.1:8610"}]}. A call for any other id is a 400, so a
key holder cannot make a model server load another model; a key may be limited to some ids ("models" in the keys
file). A listed model whose server is not running is a 503: this helper never starts or loads anything. Without a
models file, ALLOW and UPSTREAM below are used. Allowed calls stream to the upstream unchanged.
Browsers: OPTIONS (the preflight) is answered here without a key, and every answer carries
Access-Control-Allow-Origin, so a page on the same machine can call this helper directly (http://localhost:8662/v1)
with no Caddy in front. The key is still needed for every real call; no cookies are used or allowed.
Logs: time, client IP, key NAME, status. Never a key, never content.

Usage: python3 -I local-ai-auth.py [port]      (default 8662)
"""
import hashlib, hmac, http.client, json, os, sys, time
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler

CONF = os.path.expanduser(os.environ.get('LOCAL_AI_CONFIG_DIR', '~/.config/local-ai'))
KEY_FILE = os.path.expanduser(os.environ.get('LOCAL_AI_KEY_FILE', CONF + '/key'))
KEYS_FILE = os.path.expanduser(os.environ.get('LOCAL_AI_KEYS_FILE', CONF + '/keys.json'))
MODELS_FILE = os.path.expanduser(os.environ.get('LOCAL_AI_MODELS_FILE', CONF + '/models.json'))
UPSTREAM = ('127.0.0.1', 8610)  # your model server (used when there is no models file)
ALLOW = ['EXACT-MODEL-ID']  # the ids your model server serves (used when there is no models file)
FAILS, WINDOW, BLOCK, MAX_BODY = 5, 300, 900, 8 << 20
HOP = {'connection', 'keep-alive', 'transfer-encoding', 'content-length', 'proxy-connection', 'upgrade', 'te', 'trailer'}
ASKED = set('abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-, ')
fails, blocked, cache = {}, {}, {}


def fresh(path, parse, private):
    """The parsed file, re-read when it changes; None when it is not there. A private file must be mode 600."""
    try:
        st = os.stat(path)
    except FileNotFoundError:
        cache.pop(path, None)
        return None
    if private and st.st_mode & 0o077:
        raise PermissionError(path + ' must be mode 600')
    stamp = (st.st_mtime_ns, st.st_size, st.st_ino)
    if cache.get(path, (None,))[0] != stamp:
        with open(path, 'rb') as f:
            cache[path] = (stamp, parse(f.read()))
    return cache[path][1]


def keys():
    """{name: (sha256 hex, allowed model ids or None for all)}. Raises when no usable key is set."""
    out = {}
    doc = fresh(KEYS_FILE, json.loads, True)
    for name, k in ((doc or {}).get('keys') or {}).items():
        digest = str(k.get('sha256', '')).lower()
        if len(digest) == 64:
            out[str(name)] = (digest, k.get('models') if isinstance(k.get('models'), list) else None)
    old = fresh(KEY_FILE, bytes.strip, True)
    if old:
        out.setdefault('legacy', (hashlib.sha256(old).hexdigest(), None))
    if not out:
        raise FileNotFoundError('no key')
    return out


def models():
    """{model id: (host, port)}"""
    doc = fresh(MODELS_FILE, json.loads, False)
    if doc is None:
        return {m: UPSTREAM for m in ALLOW}
    out = {}
    for m in doc.get('models') or []:
        host, _, port = str(m.get('upstream', '')).rpartition(':')
        if m.get('id') and host in ('127.0.0.1', 'localhost', '::1') and port.isdigit():
            out[str(m['id'])] = (host, int(port))  # loopback only: this helper is never a way to reach another host
    return out


class H(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def ip(self):
        return self.headers.get('X-Client-IP') or self.client_address[0]

    def note(self, code):
        print(f'{time.strftime("%F %T")} {self.ip()} key={getattr(self, "who", "-")} {self.command} {self.path} {code}', flush=True)

    def reply(self, code, obj):
        body = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)
        self.note(code)

    def err(self, code, msg):
        self.reply(code, {'error': {'message': 'local-ai: ' + msg, 'code': code}})

    def authed(self):
        ip, now = self.ip(), time.time()
        if blocked.get(ip, 0) > now:
            self.err(429, 'too many failed keys, try again later'); return False
        try:
            known = keys()
        except (OSError, ValueError, AttributeError):
            self.err(503, 'no key set on the server'); return False
        got = (self.headers.get('Authorization') or '').encode()
        tok = got[7:] if got.startswith(b'Bearer ') else b''
        digest = hashlib.sha256(tok).hexdigest()
        hit = None
        for name, (want, only) in known.items():  # every entry is compared: no early exit
            if hmac.compare_digest(digest, want) and tok:
                hit = (name, only)
        if hit:
            fails.pop(ip, None)
            self.who, self.only = hit
            return True
        # shape of a rejected key only (never the key): helps spot a paste problem
        print(f'{time.strftime("%F %T")} {ip} rejected key: header={"Bearer" if got.startswith(b"Bearer ") else ("none" if not got else "other")} '
              f'len={len(tok)} spaces={tok != tok.strip() or b" " in tok}', flush=True)
        recent = [t for t in fails.get(ip, []) if now - t < WINDOW] + [now]
        fails[ip] = recent
        if len(recent) >= FAILS:
            blocked[ip], fails[ip] = now + BLOCK, []
        self.err(401, 'missing or wrong API key'); return False

    def served(self):
        """{model id: upstream} this key may use"""
        try:
            all_ = models()
        except (OSError, ValueError, AttributeError):
            return {}
        return {m: u for m, u in all_.items() if self.only is None or m in self.only}

    def do_OPTIONS(self):
        # The preflight: no key (a browser never sends one here), nothing proxied. "Allow-Headers: *" does not cover
        # Authorization, so the asked header names are echoed (names only: anything else is dropped).
        asked = self.headers.get('Access-Control-Request-Headers', '')[:400]
        self.send_response(204)
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
        if asked and set(asked) <= ASKED:
            self.send_header('Access-Control-Allow-Headers', asked)
        self.send_header('Access-Control-Allow-Private-Network', 'true')
        self.send_header('Access-Control-Max-Age', '600')
        self.send_header('Vary', 'Access-Control-Request-Headers')
        self.send_header('Content-Length', '0')
        self.end_headers()
        self.note(204)

    def do_GET(self):
        if self.path != '/v1/models': return self.err(404, 'not found')
        if not self.authed(): return
        self.reply(200, {'object': 'list', 'data': [{'id': m, 'object': 'model', 'owned_by': 'local-ai'} for m in self.served()]})

    def do_POST(self):
        if self.path != '/v1/chat/completions': return self.err(404, 'not found')
        if not self.authed(): return
        n = int(self.headers.get('Content-Length') or 0)
        if n <= 0 or n > MAX_BODY: return self.err(400, 'request body missing or too large')
        raw = self.rfile.read(n)
        try:
            model = json.loads(raw).get('model')
        except (ValueError, AttributeError):
            return self.err(400, 'body is not a JSON object')
        allowed = self.served()
        if not isinstance(model, str) or model not in allowed:
            return self.err(400, f'model not served here; use one of {sorted(allowed)}')
        up = http.client.HTTPConnection(*allowed[model], timeout=900)
        try:
            try:
                up.connect()
            except OSError:
                return self.err(503, 'that model is not running on the server right now')
            up.request('POST', self.path, raw, {'Content-Type': 'application/json', 'Accept': self.headers.get('Accept', '*/*')})
            r = up.getresponse()
            self.send_response(r.status)
            for h, v in r.getheaders():
                if h.lower() not in HOP and not h.lower().startswith('access-control-'): self.send_header(h, v)
            self.send_header('Access-Control-Allow-Origin', '*')  # ours only: never two, never the upstream's
            self.send_header('Connection', 'close')
            self.end_headers()
            while chunk := r.read1(65536):
                self.wfile.write(chunk); self.wfile.flush()
            self.note(r.status)
        except OSError:
            self.note('upstream-error')
        finally:
            up.close()
            self.close_connection = True


if __name__ == '__main__':
    ThreadingHTTPServer(('127.0.0.1', int(sys.argv[1]) if len(sys.argv) > 1 else 8662), H).serve_forever()
