# Gemma 4 26B-A4B

<!-- written by gen-pages.py from models.json: edit that file, not this page -->

```
ai-model gemma-4-26b-a4b pull
ai-model gemma-4-26b-a4b start      # then: status, health, stop
```

| `--quant` | runtime | files from | download |
|---|---|---|---|
| `UD-Q4_K_M` | [llama.cpp](../runtimes/llama_cpp.py) | [unsloth/gemma-4-26B-A4B-it-GGUF](https://huggingface.co/unsloth/gemma-4-26B-A4B-it-GGUF) `*-UD-Q4_K_M.gguf` | 16.9 GB |

After `start`, the base URL is `http://localhost:8080/v1` (or your `--port`). The model id is `gemma-4-26b-a4b`.

llama.cpp: `--ctx N` sets the context size, `--ngl N` the layers on the GPU (default: all), and anything after `--` goes to `llama-server` as it is.

## Notes

- Fast and stays on a 24 GB card up to 128k of context, but it scored 1 of 5 on the scene build.

Numbers for this model, where we have them: [benchmarks](../../benchmarks/). All commands and settings: [loaders README](../README.md).
