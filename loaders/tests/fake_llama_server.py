#!/usr/bin/env python3
"""Stands in for llama-server in the tests: same flags, answers /v1/models and a chat."""
import json, sys, time
from http.server import BaseHTTPRequestHandler, HTTPServer

args = sys.argv[1:]
opt = lambda k, d=None: args[args.index(k) + 1] if k in args else d
if "--die" in args:
    print("fake: cannot load model"); sys.exit(7)
print("fake llama-server args: " + " ".join(args), flush=True)
t_ready = time.time() + float(opt("--load-seconds", "0"))


class H(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def reply(self, code, obj):
        b = json.dumps(obj).encode()
        self.send_response(code); self.send_header("Content-Length", str(len(b))); self.end_headers(); self.wfile.write(b)

    def do_GET(self):
        self.reply(200, {"data": [{"id": opt("--alias", "m")}]})

    def do_POST(self):
        self.rfile.read(int(self.headers.get("Content-Length") or 0))
        if time.time() < t_ready:
            return self.reply(503, {"error": {"message": "Loading model"}})
        self.reply(200, {"choices": [{"message": {"role": "assistant", "content": "H"}}]})


HTTPServer((opt("--host"), int(opt("--port"))), H).serve_forever()
