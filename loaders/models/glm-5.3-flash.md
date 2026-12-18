# GLM-5.3-Flash

<!-- written by gen-pages.py from models.json: edit that file, not this page -->

```
ai-model glm-5.3-flash pull
ai-model glm-5.3-flash start      # then: status, health, stop
```

| `--quant` | runtime | files from | download |
|---|---|---|---|
| `UD-IQ4_XS` | [llama.cpp](../runtimes/llama_cpp.py) | [unsloth/GLM-5.3-Flash-GGUF](https://huggingface.co/unsloth/GLM-5.3-Flash-GGUF) `UD-IQ4_XS/*.gguf` | 156.8 GB |

After `start`, the base URL is `http://localhost:8080/v1` (or your `--port`). The model id is `glm-5.3-flash`.

llama.cpp: `--ctx N` sets the context size, `--ngl N` the layers on the GPU (default: all), and anything after `--` goes to `llama-server` as it is.

## Notes

- 157 GB in five files: a large-memory machine only.

Numbers for this model, where we have them: [benchmarks](../../benchmarks/). All commands and settings: [loaders README](../README.md).
