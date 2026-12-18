"""Runtime: mlx-lm (mlx_lm.server), Apple silicon only.

Install: python3 -m venv ~/venvs/mlx && ~/venvs/mlx/bin/pip install mlx-lm
Binary: `mlx_lm.server` on PATH, or AI_MODEL_MLX_SERVER=/path/to/venv/bin/mlx_lm.server.
A model that needs its own mlx-lm build names its own variable in models.json ("server_env").
--ctx is not a server setting here: mlx-lm grows the context as the prompt grows.
"""
import os

INSTALL = "Install mlx-lm (mlx_lm.server on PATH) or set AI_MODEL_MLX_SERVER."


def command(ctx):
    v = ctx["variant"]
    binary = (v.get("server_env") and os.environ.get(v["server_env"])) or os.environ.get("AI_MODEL_MLX_SERVER") or "mlx_lm.server"
    # the repository id, not the folder: that is the model id clients must send. HF_HUB_OFFLINE=1 is set by
    # ai-model, so the server reads the pulled copy and never downloads.
    cmd = [binary, "--model", ctx["repo"], "--host", ctx["host"], "--port", str(ctx["port"]), "--log-level", "WARNING"]
    return cmd + ctx["args"], {}, ctx["repo"]
