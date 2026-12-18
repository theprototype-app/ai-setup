# ai-model: one command for every local model

`loaders/ai-model` pulls, starts, checks and stops the local models these benchmarks measured. It is one Python
file (standard library only) plus a small script per runtime, so a model start is the same line on a Mac, a
Windows PC under WSL, or Linux:

```
ai-model list
ai-model qwen3.8-27b pull [--quant Q]
ai-model qwen3.8-27b start [--quant Q] [--port N] [--ctx N] [--host H] [--ngl N] [--wait SEC] [-- extra server args]
ai-model qwen3.8-27b status
ai-model qwen3.8-27b health      # asks the server for a one-token answer
ai-model qwen3.8-27b stop
```

`start` prints the OpenAI-compatible address (`http://127.0.0.1:<port>/v1`) that the agent, the in-app chat and the
benchmark tools take as their endpoint. `list` shows every model, its runtime and its quants (the default is marked
`*`); each model also has a page in `models/`.

## Runtimes

| runtime | needs | set |
|---|---|---|
| llama-cpp | llama.cpp `llama-server` | `llama-server` on PATH, or `AI_MODEL_LLAMA_SERVER` |
| llama-cpp-prism | PrismML's llama.cpp fork (Ternary Bonsai PTQ1_0) | `AI_MODEL_LLAMA_SERVER_PRISM` |
| mlx-lm | `mlx_lm.server` (Mac) | `AI_MODEL_MLX_SERVER` |
| inkling-mlx | a Python with `mlx`, `mlx-lm`, `transformers` (Inkling-Small) | `AI_MODEL_INKLING_PYTHON` |

## Settings (environment)

| variable | meaning |
|---|---|
| `AI_MODEL_HUB` | Hugging Face hub folder to read and fill (default: your Hugging Face cache) |
| `AI_MODEL_HOME` | pid files and logs (default `~/.local/state/ai-model`) |
| `AI_MODEL_PORT`, `AI_MODEL_HOST` | default port and bind address (host default `127.0.0.1`) |
| `AI_MODEL_MIN_FREE_GB` | `pull` refuses unless this much disk stays free afterwards (default 20) |
| `AI_MODEL_PULL_CMD` | your own fetch command, called as `CMD <org/name> <revision> <glob>...`; default is the `hf` CLI |
| `AI_MODEL_BUSY_CMD` | a command that exits non-zero while the machine must not be touched (see `hooks/busy-check.sample.sh`) |
| `AI_MODEL_ALLOW_MULTIPLE=1` | allow a second model next to a running one (default: one at a time) |
| `AI_MODEL_REGISTRY` | another model list instead of `models.json` |

The busy check runs before `pull`, `start` and `stop` (`stop --force` skips it). That is how a shared machine keeps a
timing run quiet: the check fails while it is running, and nobody starts or stops a model under it.

## Exit codes

0 ok; 1 error (server exited, pull failed, not running); 3 refused by the busy check; 6 the server is up but did
not answer the health check.

## Notes

- `--ngl 0` runs a llama.cpp model on the CPU only, which is how the test suite checks a real start without a GPU.
- Choose a model and a context that fit the card: a nearly full 24 GB card pages into system memory and generation falls
  to under 1 tok/s (see the Windows section of the benchmarks).
- Tests: `python3 -m unittest discover -s tests` (stubs, no model needed).
