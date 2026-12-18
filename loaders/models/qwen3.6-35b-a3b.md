# Qwen3.6 35B-A3B

<!-- written by gen-pages.py from models.json: edit that file, not this page -->

```
ai-model qwen3.6-35b-a3b pull
ai-model qwen3.6-35b-a3b start      # then: status, health, stop
```

| `--quant` | runtime | files from | download |
|---|---|---|---|
| `UD-Q4_K_M` | [llama.cpp](../runtimes/llama_cpp.py) | [unsloth/Qwen3.6-35B-A3B-GGUF](https://huggingface.co/unsloth/Qwen3.6-35B-A3B-GGUF) `*-UD-Q4_K_M.gguf` | 22.1 GB |

After `start`, the base URL is `http://localhost:8080/v1` (or your `--port`). The model id is `qwen3.6-35b-a3b`.

llama.cpp: `--ctx N` sets the context size, `--ngl N` the layers on the GPU (default: all), and anything after `--` goes to `llama-server` as it is.

## Notes

- The faster pick in the [benchmarks](../../benchmarks/): use it with thinking **on**.
- The file nearly fills a 24 GB card.

Numbers for this model, where we have them: [benchmarks](../../benchmarks/). All commands and settings: [loaders README](../README.md).
