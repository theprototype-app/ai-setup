# NVIDIA Nemotron 3.5 Super VL 120B-A12B

<!-- written by gen-pages.py from models.json: edit that file, not this page -->

```
ai-model nemotron-3.5-super-vl-120b pull
ai-model nemotron-3.5-super-vl-120b start      # then: status, health, stop
```

| `--quant` | runtime | files from | download |
|---|---|---|---|
| `Q8_0` | [llama.cpp](../runtimes/llama_cpp.py) | [unsloth/NVIDIA-Nemotron-3.5-Super-VL-120B-A12B-GGUF](https://huggingface.co/unsloth/NVIDIA-Nemotron-3.5-Super-VL-120B-A12B-GGUF) `Q8_0/*.gguf` | 131.6 GB |

After `start`, the base URL is `http://localhost:8080/v1` (or your `--port`). The model id is `nemotron-3.5-super-vl-120b`.

llama.cpp: `--ctx N` sets the context size, `--ngl N` the layers on the GPU (default: all), and anything after `--` goes to `llama-server` as it is.

## Notes

- 132 GB in four files: a large-memory machine only.

Numbers for this model, where we have them: [benchmarks](../../benchmarks/). All commands and settings: [loaders README](../README.md).
