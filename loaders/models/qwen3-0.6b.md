# Qwen3 0.6B (test model)

<!-- written by gen-pages.py from models.json: edit that file, not this page -->

```
ai-model qwen3-0.6b pull
ai-model qwen3-0.6b start      # then: status, health, stop
```

| `--quant` | runtime | files from | download |
|---|---|---|---|
| `Q4_K_M` (default) | [llama.cpp](../runtimes/llama_cpp.py) | [unsloth/Qwen3-0.6B-GGUF](https://huggingface.co/unsloth/Qwen3-0.6B-GGUF) `*-Q4_K_M.gguf` | 0.4 GB |
| `mlx-4bit` | [mlx-lm (Apple silicon)](../runtimes/mlx_lm.py) | [mlx-community/Qwen3-0.6B-4bit](https://huggingface.co/mlx-community/Qwen3-0.6B-4bit) `*` | 0.4 GB |

After `start`, the base URL is `http://localhost:8080/v1` (or your `--port`). The model id is `mlx-community/Qwen3-0.6B-4bit` / `qwen3-0.6b`.

llama.cpp: `--ctx N` sets the context size, `--ngl N` the layers on the GPU (default: all), and anything after `--` goes to `llama-server` as it is.

## Notes

- Too small for real work. It is here to try the loader end to end in a minute: pull, start, health, stop.

Numbers for this model, where we have them: [benchmarks](../../benchmarks/). All commands and settings: [loaders README](../README.md).
