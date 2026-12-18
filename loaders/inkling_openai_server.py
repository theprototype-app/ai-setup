#!/usr/bin/env python3
"""A thin OpenAI-compatible server for Inkling MLX files.

    python inkling_openai_server.py --model /path/to/Inkling-Small-mlx-2bit --port 8080

It imports the loader that ships inside the model folder (inkling_mlx/), so the folder must be a
full copy of the model repository. Needs mlx, mlx-lm and transformers; Apple silicon only.

What it does: GET /v1/models, GET /health, POST /v1/chat/completions (with or without "stream").
What it does not: sampling (decoding is greedy, "temperature" is ignored), images and audio,
parallel requests (one at a time), and tool calls as structured output: "tools" are given to the
chat template, but whatever the model writes comes back as text in "content".

--backend echo answers without any model; it exists so the HTTP layer can be tested anywhere.
"""
import argparse, json, os, sys, threading, time, uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer


class EchoBackend:
    """No model: 'tokens' are the words of the last user message."""

    def encode_chat(self, messages, tools=None, **kw):
        last = next((m.get("content") or "" for m in reversed(messages) if m.get("role") == "user"), "")
        return str(last).split() or ["ok"]

    def generate(self, ids, max_new):
        for t in (ids * (max_new // len(ids) + 1))[:max_new]:
            yield t

    def decode(self, ids):
        return " ".join(ids)


class InklingBackend:
    def __init__(self, path):
        sys.path.insert(0, path)  # the loader lives inside the model folder
        import mlx.core as mx
        from inkling_mlx.cache import make_cache
        from inkling_mlx.generate import load_tokenizer
        from inkling_mlx.load import load
        self.mx, self.make_cache = mx, make_cache
        self.model, self.config = load(path)
        self.tok = load_tokenizer(path)
        if not getattr(self.tok, "chat_template", None):
            tpl = os.path.join(path, "chat_template.jinja")
            if os.path.isfile(tpl):
                self.tok.chat_template = open(tpl).read()
        self.eos = {self.config.eos_token_id, getattr(self.tok, "eos_token_id", None)} - {None}

    def encode_chat(self, messages, tools=None, **kw):
        ids = self.tok.apply_chat_template(messages, tools=tools or None, add_generation_prompt=True, tokenize=True, **kw)
        if hasattr(ids, "keys"):  # some tokenizer versions return a BatchEncoding
            ids = ids["input_ids"]
        return list(ids)

    def generate(self, ids, max_new):
        # the same loop as inkling_mlx.generate.greedy_generate, one token at a time so it can stream
        mx, caches = self.mx, self.make_cache(self.model)
        logits = self.model(mx.array([ids]), caches=caches, start_pos=0, last_logit_only=True)
        pos = len(ids)
        for _ in range(max_new):
            nxt = int(mx.argmax(logits[0, -1]).item())
            if nxt in self.eos:
                return
            yield nxt
            logits = self.model(mx.array([[nxt]]), caches=caches, start_pos=pos, last_logit_only=True)
            pos += 1

    def decode(self, ids):
        return self.tok.decode(ids, skip_special_tokens=True)


def cut_at_stop(text, stops):
    hits = [text.find(s) for s in stops if s and s in text]
    return (text[:min(hits)], True) if hits else (text, False)


def make_handler(backend, model_id, max_ctx, cors, lock):
    class H(BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"

        def log_message(self, fmt, *args):
            sys.stderr.write("[%s] %s\n" % (time.strftime("%F %T"), fmt % args))

        def cors_headers(self):
            if cors:
                self.send_header("Access-Control-Allow-Origin", cors)
                self.send_header("Access-Control-Allow-Headers", "Authorization, Content-Type")
                self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
                self.send_header("Vary", "Origin")

        def send_json(self, code, obj):
            body = json.dumps(obj).encode()
            self.send_response(code)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.cors_headers()
            self.end_headers()
            self.wfile.write(body)

        def error(self, code, msg, kind="invalid_request_error"):
            self.send_json(code, {"error": {"message": msg, "type": kind}})

        def do_OPTIONS(self):
            self.send_response(204)
            self.send_header("Content-Length", "0")
            self.cors_headers()
            self.end_headers()

        def do_GET(self):
            path = self.path.split("?")[0].rstrip("/")
            if path == "/v1/models":
                return self.send_json(200, {"object": "list", "data": [{"id": model_id, "object": "model", "owned_by": "local"}]})
            if path == "/health":
                return self.send_json(200, {"status": "ok"})
            self.error(404, "not found")

        def do_POST(self):
            if self.path.split("?")[0].rstrip("/") != "/v1/chat/completions":
                return self.error(404, "not found")
            try:
                n = int(self.headers.get("Content-Length") or 0)
                req = json.loads(self.rfile.read(n) or b"{}")
                messages = req["messages"]
                assert isinstance(messages, list) and messages
            except Exception:
                return self.error(400, "the body must be JSON with a non-empty 'messages' list")
            max_new = int(req.get("max_completion_tokens") or req.get("max_tokens") or 512)
            stops = req.get("stop") or []
            stops = [stops] if isinstance(stops, str) else list(stops)
            kw = {"reasoning_effort": req["reasoning_effort"]} if req.get("reasoning_effort") is not None else {}
            try:
                ids = backend.encode_chat(messages, req.get("tools"), **kw)
            except Exception as e:
                return self.error(400, "could not build the prompt: %s" % e)
            if max_ctx and len(ids) + max_new > max_ctx:
                return self.error(400, "prompt (%d tokens) plus max_tokens (%d) is over --ctx %d" % (len(ids), max_new, max_ctx),
                                  "context_length_exceeded")
            rid, created = "chatcmpl-" + uuid.uuid4().hex[:24], int(time.time())
            stream = bool(req.get("stream"))

            def chunk(delta, finish=None):
                return {"id": rid, "object": "chat.completion.chunk", "created": created, "model": model_id,
                        "choices": [{"index": 0, "delta": delta, "finish_reason": finish}]}

            def sse(obj):
                self.wfile.write(b"data: " + (obj if isinstance(obj, bytes) else json.dumps(obj).encode()) + b"\n\n")
                self.wfile.flush()

            with lock:  # one generation at a time: one model, one cache
                out, text, sent, finish = [], "", 0, "length"
                try:
                    if stream:
                        self.send_response(200)
                        self.send_header("Content-Type", "text/event-stream")
                        self.send_header("Cache-Control", "no-cache")
                        self.send_header("Connection", "close")
                        self.cors_headers()
                        self.end_headers()
                        sse(chunk({"role": "assistant", "content": ""}))
                    gen = backend.generate(ids, max_new)
                    for t in gen:
                        out.append(t)
                        text, stopped = cut_at_stop(backend.decode(out), stops)
                        if stream and not text.endswith("�") and len(text) > sent:
                            sse(chunk({"content": text[sent:]}))
                            sent = len(text)
                        if stopped:
                            finish = "stop"
                            gen.close()
                            break
                    else:
                        if len(out) < max_new:
                            finish = "stop"
                except (BrokenPipeError, ConnectionResetError):
                    return
                except Exception as e:
                    if stream:
                        sse({"error": {"message": str(e), "type": "server_error"}})
                        self.close_connection = True
                        return
                    return self.error(500, "generation failed: %s" % e, "server_error")
            usage = {"prompt_tokens": len(ids), "completion_tokens": len(out), "total_tokens": len(ids) + len(out)}
            if stream:
                if len(text) > sent:
                    sse(chunk({"content": text[sent:]}))
                sse(dict(chunk({}, finish), usage=usage))
                sse(b"[DONE]")
                self.close_connection = True
                return
            self.send_json(200, {"id": rid, "object": "chat.completion", "created": created, "model": model_id, "usage": usage,
                                 "choices": [{"index": 0, "finish_reason": finish, "message": {"role": "assistant", "content": text}}]})

    return H


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--model", help="folder with the model files and inkling_mlx/")
    ap.add_argument("--model-id", help="id listed by /v1/models (default: the folder name)")
    ap.add_argument("--host", default="127.0.0.1")
    ap.add_argument("--port", type=int, default=8080)
    ap.add_argument("--ctx", type=int, default=0, help="refuse prompt + max_tokens above this many tokens (0 = no limit)")
    ap.add_argument("--cors-origin", default="https://theprototype.app", help="'' turns the CORS headers off")
    ap.add_argument("--backend", choices=["inkling", "echo"], default="inkling")
    a = ap.parse_args()
    if a.backend == "inkling":
        if not a.model or not os.path.isdir(os.path.join(a.model, "inkling_mlx")):
            sys.exit("--model must be a folder that holds the model files and its inkling_mlx/ loader")
        backend = InklingBackend(os.path.realpath(a.model))
    else:
        backend = EchoBackend()
    model_id = a.model_id or os.path.basename(os.path.normpath(a.model or "echo"))
    srv = ThreadingHTTPServer((a.host, a.port), make_handler(backend, model_id, a.ctx, a.cors_origin, threading.Lock()))
    sys.stderr.write("serving %s on http://%s:%d/v1\n" % (model_id, a.host, a.port))
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
