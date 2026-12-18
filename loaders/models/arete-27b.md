# Nous Research Arete 27B

<!-- written by gen-pages.py from models.json: edit that file, not this page -->

```
ai-model arete-27b pull
ai-model arete-27b start      # then: status, health, stop
```

| `--quant` | runtime | files from | download |
|---|---|---|---|
| `Q4_K_M` (default) | [llama.cpp](../runtimes/llama_cpp.py) | [bartowski/NousResearch_Arete-27B-GGUF](https://huggingface.co/bartowski/NousResearch_Arete-27B-GGUF) `*-Q4_K_M.gguf` | 17.2 GB |
| `Q6_K` | [llama.cpp](../runtimes/llama_cpp.py) | [bartowski/NousResearch_Arete-27B-GGUF](https://huggingface.co/bartowski/NousResearch_Arete-27B-GGUF) `*-Q6_K.gguf` | 23.6 GB |

After `start`, the base URL is `http://localhost:8080/v1` (or your `--port`). The model id is `arete-27b`.

llama.cpp: `--ctx N` sets the context size, `--ngl N` the layers on the GPU (default: all), and anything after `--` goes to `llama-server` as it is.

Numbers for this model, where we have them: [benchmarks](../../benchmarks/). All commands and settings: [loaders README](../README.md).
