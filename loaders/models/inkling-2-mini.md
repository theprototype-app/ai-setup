# Inkling 2 Mini

<!-- written by gen-pages.py from models.json: edit that file, not this page -->

```
ai-model inkling-2-mini pull
ai-model inkling-2-mini start      # then: status, health, stop
```

| `--quant` | runtime | files from | download |
|---|---|---|---|
| `UD-Q4_K_M` (default) | [llama.cpp](../runtimes/llama_cpp.py) | [unsloth/Inkling-2-Mini-GGUF](https://huggingface.co/unsloth/Inkling-2-Mini-GGUF) `*-UD-Q4_K_M.gguf` | 16.6 GB |
| `UD-Q8_K_XL` | [llama.cpp](../runtimes/llama_cpp.py) | [unsloth/Inkling-2-Mini-GGUF](https://huggingface.co/unsloth/Inkling-2-Mini-GGUF) `*-UD-Q8_K_XL.gguf` | 22.9 GB |

After `start`, the base URL is `http://localhost:8080/v1` (or your `--port`). The model id is `inkling-2-mini`.

llama.cpp: `--ctx N` sets the context size, `--ngl N` the layers on the GPU (default: all), and anything after `--` goes to `llama-server` as it is.

Numbers for this model, where we have them: [benchmarks](../../benchmarks/). All commands and settings: [loaders README](../README.md).
