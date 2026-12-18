"""Runtime: PrismML's llama.cpp fork, needed for the Bonsai PTQ1_0 packing.

Stock llama.cpp does not read PTQ1_0. Get the fork's prebuilt llama-server from
https://github.com/PrismML-Eng/llama.cpp/releases and point AI_MODEL_LLAMA_SERVER_PRISM at it.
There is no PATH fallback on purpose: a stock llama-server found by accident is the wrong binary.
"""
import importlib.util, os

INSTALL = "Set AI_MODEL_LLAMA_SERVER_PRISM to the llama-server of PrismML's llama.cpp fork."
ENV = "AI_MODEL_LLAMA_SERVER_PRISM"

_spec = importlib.util.spec_from_file_location("ai_model_llama_cpp", os.path.join(os.path.dirname(__file__), "llama_cpp.py"))
_base = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_base)


def command(ctx):
    if not os.environ.get(ENV):
        raise SystemExit("ai-model: " + INSTALL)
    return _base.command(ctx, ENV)
