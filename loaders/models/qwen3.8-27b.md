# Qwen3.8 27B

<!-- written by gen-pages.py from models.json: edit that file, not this page -->

```
ai-model qwen3.8-27b pull
ai-model qwen3.8-27b start      # then: status, health, stop
```

| `--quant` | runtime | files from | download |
|---|---|---|---|
| `UD-Q4_K_M` (default) | [llama.cpp](../runtimes/llama_cpp.py) | [unsloth/Qwen3.8-27B-GGUF](https://huggingface.co/unsloth/Qwen3.8-27B-GGUF) `*-UD-Q4_K_M.gguf` | 16.6 GB |
| `Q8_0` | [llama.cpp](../runtimes/llama_cpp.py) | [unsloth/Qwen3.8-27B-GGUF](https://huggingface.co/unsloth/Qwen3.8-27B-GGUF) `*-Q8_0.gguf` | 29.0 GB |
| `mlx-4bit` | [mlx-lm (Apple silicon)](../runtimes/mlx_lm.py) | [mlx-community/Qwen3.8-27B-4bit](https://huggingface.co/mlx-community/Qwen3.8-27B-4bit) `*` | 15.0 GB |
| `mlx-8bit` | [mlx-lm (Apple silicon)](../runtimes/mlx_lm.py) | [mlx-community/Qwen3.8-27B-8bit](https://huggingface.co/mlx-community/Qwen3.8-27B-8bit) `*` | see the model page |

After `start`, the base URL is `http://localhost:8080/v1` (or your `--port`). The model id is `mlx-community/Qwen3.8-27B-4bit` / `mlx-community/Qwen3.8-27B-8bit` / `qwen3.8-27b`.

llama.cpp: `--ctx N` sets the context size, `--ngl N` the layers on the GPU (default: all), and anything after `--` goes to `llama-server` as it is.

## Notes

- The pick for a 24-32 GB machine in the [benchmarks](../../benchmarks/): use it with thinking **off**.
- On a 24 GB card the context passed the memory check up to 64k (`--ctx 65536`).

Numbers for this model, where we have them: [benchmarks](../../benchmarks/). All commands and settings: [loaders README](../README.md).
