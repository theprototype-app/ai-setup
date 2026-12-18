"""Runtime: llama.cpp (llama-server) for GGUF files.

Install: a release build from https://github.com/ggml-org/llama.cpp/releases (or brew install llama.cpp).
Binary: `llama-server` on PATH, or AI_MODEL_LLAMA_SERVER=/path/to/llama-server.
"""
import os

INSTALL = "Install llama.cpp (llama-server on PATH) or set AI_MODEL_LLAMA_SERVER."
ENV = "AI_MODEL_LLAMA_SERVER"


def first_gguf(ctx):
    ggufs = sorted(f for f in ctx["files"] if f.endswith(".gguf"))
    return os.path.join(ctx["snapshot"], ggufs[0])  # a split model is loaded from its first part


def command(ctx, env_name=ENV):
    binary = os.environ.get(env_name) or "llama-server"
    cmd = [binary, "-m", first_gguf(ctx), "--host", ctx["host"], "--port", str(ctx["port"]),
           "--alias", ctx["name"], "--jinja", "--no-webui", "-ngl", str(99 if ctx["ngl"] is None else ctx["ngl"])]
    if ctx["ctx"]:
        cmd += ["-c", str(ctx["ctx"])]
    return cmd + ctx["args"], {}, ctx["name"]
