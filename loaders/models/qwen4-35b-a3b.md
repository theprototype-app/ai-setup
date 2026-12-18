# Qwen4 35B-A3B

<!-- written by gen-pages.py from models.json: edit that file, not this page -->

```
ai-model qwen4-35b-a3b pull
ai-model qwen4-35b-a3b start      # then: status, health, stop
```

| `--quant` | runtime | files from | download |
|---|---|---|---|
| `UD-Q4_K_M` (default) | [llama.cpp](../runtimes/llama_cpp.py) | [unsloth/Qwen4-35B-A3B-GGUF](https://huggingface.co/unsloth/Qwen4-35B-A3B-GGUF) `UD-Q4_K_M/*.gguf` | 35.2 GB |
| `IQ1_M` | [llama.cpp](../runtimes/llama_cpp.py) | [bartowski/Qwen4-35B-A3B-GGUF](https://huggingface.co/bartowski/Qwen4-35B-A3B-GGUF) `*-IQ1_M.gguf` | 21.8 GB |
| `mlx-4bit` | [mlx-lm (Apple silicon)](../runtimes/mlx_lm.py) | [mlx-community/Qwen4-35B-A3B-4bit](https://huggingface.co/mlx-community/Qwen4-35B-A3B-4bit) `*` | see the model page |

After `start`, the base URL is `http://localhost:8080/v1` (or your `--port`). The model id is `mlx-community/Qwen4-35B-A3B-4bit` / `qwen4-35b-a3b`.

llama.cpp: `--ctx N` sets the context size, `--ngl N` the layers on the GPU (default: all), and anything after `--` goes to `llama-server` as it is.

## Notes

- UD-Q4_K_M (35.2 GB, two files) does not fit a 24 GB card: keep the experts of the first layers on the CPU, `ai-model qwen4-35b-a3b start -- -ncmoe 6` (6 was the fastest setting that still loaded on an RTX 4090).
- mlx-4bit needed an mlx-lm build with Qwen4 support when it was measured (not in a release then): install that build in its own venv and set `AI_MODEL_MLX_SERVER_QWEN4` to its `mlx_lm.server`.

Numbers for this model, where we have them: [benchmarks](../../benchmarks/). All commands and settings: [loaders README](../README.md).
