"""Runtime: Inkling MLX files, Apple silicon only.

mlx-lm cannot load Inkling. The model repository carries its own loader (the folder inkling_mlx/,
Apache-2.0, from PipeNetwork/inkling-mlx); ../inkling_openai_server.py imports it from the pulled
snapshot and puts a small OpenAI-compatible server in front.

Install: python3 -m venv ~/venvs/inkling && ~/venvs/inkling/bin/pip install mlx mlx-lm transformers
Python: AI_MODEL_INKLING_PYTHON=/path/to/venv/bin/python (default: python3 on PATH).
"""
import os

INSTALL = "Set AI_MODEL_INKLING_PYTHON to a Python that has mlx, mlx-lm and transformers."


def command(ctx):
    py = os.environ.get("AI_MODEL_INKLING_PYTHON") or "python3"
    cmd = [py, os.path.join(ctx["here"], "inkling_openai_server.py"), "--model", ctx["snapshot"],
           "--model-id", ctx["repo"], "--host", ctx["host"], "--port", str(ctx["port"])]
    if ctx["ctx"]:
        cmd += ["--ctx", str(ctx["ctx"])]
    return cmd + ctx["args"], {}, ctx["repo"]
