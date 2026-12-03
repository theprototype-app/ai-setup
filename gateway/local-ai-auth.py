#!/usr/bin/env python3
"""local-ai-auth: a small key and allow-list proxy for a model server.

Caddy proxies GET /v1/models and POST /v1/chat/completions here (127.0.0.1 only) with X-Client-IP. Each call needs
"Authorization: Bearer <key>", the key in a file (default ~/.config/local-ai/key, mode 600; constant-time compare;
re-read when it changes). Failed keys are rate-limited per client IP: 5 in 5 minutes -> 429 for 15 minutes. The
model must be on ALLOW or the call is a 400, so a key holder cannot make the model server load another model;
/v1/models lists ALLOW only. Allowed calls stream to the upstream unchanged. Logs client IP and status only.

Usage: python3 -I local-ai-auth.py [port]      (default 8662)
"""
import hmac, http.client, json, os, sys, time
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler

KEY_FILE = os.path.expanduser(os.environ.get('LOCAL_AI_KEY_FILE', '~/.config/local-ai/key'))
UPSTREAM = ('127.0.0.1', 8610)  # your model server
ALLOW = ['EXACT-MODEL-ID']  # the ids your model server serves
FAILS, WINDOW, BLOCK, MAX_BODY = 5, 300, 900, 8 << 20
HOP = {'connection', 'keep-alive', 'transfer-encoding', 'content-length', 'proxy-connection', 'upgrade', 'te', 'trailer'}
fails, blocked, cache = {}, {}, {'mtime': None, 'key': b''}


def key():
    st = os.stat(KEY_FILE)
    if st.st_mode & 0o077:
        raise PermissionError('key file must be mode 600')
    if st.st_mtime != cache['mtime']:
        cache['key'] = open(KEY_FILE, 'rb').read().strip()
        cache['mtime'] = st.st_mtime
    return cache['key']


class H(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def note(self, code):
        print(f'{time.strftime("%F %T")} {self.headers.get("X-Client-IP", "?")} {self.command} {self.path} {code}', flush=True)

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
        ip, now = self.headers.get('X-Client-IP', '?'), time.time()
        if blocked.get(ip, 0) > now:
            self.err(429, 'too many failed keys, try again later'); return False
        try:
            k = key()
        except (OSError, PermissionError):
            self.err(503, 'no key set on the server'); return False
        got = (self.headers.get('Authorization') or '').encode()
        if k and hmac.compare_digest(got, b'Bearer ' + k):
            fails.pop(ip, None); return True
        # shape of a rejected key only (never the key): helps spot a paste problem
        tok = got[7:] if got.startswith(b'Bearer ') else got
        print(f'{time.strftime("%F %T")} {ip} rejected key: header={"Bearer" if got.startswith(b"Bearer ") else ("none" if not got else "other")} '
              f'len={len(tok)} want_len={len(k)} spaces={tok != tok.strip() or b" " in tok}', flush=True)
        recent = [t for t in fails.get(ip, []) if now - t < WINDOW] + [now]
        fails[ip] = recent
        if len(recent) >= FAILS:
            blocked[ip], fails[ip] = now + BLOCK, []
        self.err(401, 'missing or wrong API key'); return False

    def do_GET(self):
        if self.path != '/v1/models': return self.err(404, 'not found')
        if not self.authed(): return
        self.reply(200, {'object': 'list', 'data': [{'id': m, 'object': 'model', 'owned_by': 'local-ai'} for m in ALLOW]})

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
        if model not in ALLOW: return self.err(400, f'model not served here; use one of {ALLOW}')
        up = http.client.HTTPConnection(*UPSTREAM, timeout=900)
        try:
            up.request('POST', self.path, raw, {'Content-Type': 'application/json', 'Accept': self.headers.get('Accept', '*/*')})
            r = up.getresponse()
            self.send_response(r.status)
            for h, v in r.getheaders():
                if h.lower() not in HOP: self.send_header(h, v)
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


ThreadingHTTPServer(('127.0.0.1', int(sys.argv[1]) if len(sys.argv) > 1 else 8662), H).serve_forever()
