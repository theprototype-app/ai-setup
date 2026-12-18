# Devstral Small 2 24B

<!-- written by gen-pages.py from models.json: edit that file, not this page -->

```
ai-model devstral-small-2-24b pull
ai-model devstral-small-2-24b start      # then: status, health, stop
```

| `--quant` | runtime | files from | download |
|---|---|---|---|
| `Q4_K_M` | [llama.cpp](../runtimes/llama_cpp.py) | [unsloth/Devstral-Small-2-24B-Instruct-2512-GGUF](https://huggingface.co/unsloth/Devstral-Small-2-24B-Instruct-2512-GGUF) `*-Q4_K_M.gguf` | 14.3 GB |

After `start`, the base URL is `http://localhost:8080/v1` (or your `--port`). The model id is `devstral-small-2-24b`.

llama.cpp: `--ctx N` sets the context size, `--ngl N` the layers on the GPU (default: all), and anything after `--` goes to `llama-server` as it is.

Numbers for this model, where we have them: [benchmarks](../../benchmarks/). All commands and settings: [loaders README](../README.md).
