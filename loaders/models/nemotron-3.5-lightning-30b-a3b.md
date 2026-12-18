# NVIDIA Nemotron 3.5 Lightning 30B-A3B

<!-- written by gen-pages.py from models.json: edit that file, not this page -->

```
ai-model nemotron-3.5-lightning-30b-a3b pull
ai-model nemotron-3.5-lightning-30b-a3b start      # then: status, health, stop
```

| `--quant` | runtime | files from | download |
|---|---|---|---|
| `IQ4_XS` (default) | [llama.cpp](../runtimes/llama_cpp.py) | [bartowski/NVIDIA-Nemotron-3.5-Lightning-30B-A3B-GGUF](https://huggingface.co/bartowski/NVIDIA-Nemotron-3.5-Lightning-30B-A3B-GGUF) `*-IQ4_XS.gguf` | 18.9 GB |
| `Q4_K_M` | [llama.cpp](../runtimes/llama_cpp.py) | [bartowski/NVIDIA-Nemotron-3.5-Lightning-30B-A3B-GGUF](https://huggingface.co/bartowski/NVIDIA-Nemotron-3.5-Lightning-30B-A3B-GGUF) `*-Q4_K_M.gguf` | 25.5 GB |

After `start`, the base URL is `http://localhost:8080/v1` (or your `--port`). The model id is `nemotron-3.5-lightning-30b-a3b`.

llama.cpp: `--ctx N` sets the context size, `--ngl N` the layers on the GPU (default: all), and anything after `--` goes to `llama-server` as it is.

## Notes

- Q4_K_M (25.5 GB) is larger than a 24 GB card; IQ4_XS fits.

Numbers for this model, where we have them: [benchmarks](../../benchmarks/). All commands and settings: [loaders README](../README.md).
