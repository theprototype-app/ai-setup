# Inkling 2 Small

<!-- written by gen-pages.py from models.json: edit that file, not this page -->

```
ai-model inkling-2-small pull
ai-model inkling-2-small start      # then: status, health, stop
```

| `--quant` | runtime | files from | download |
|---|---|---|---|
| `IQ1_S` (default) | [llama.cpp](../runtimes/llama_cpp.py) | [unsloth/Inkling-2-Small-GGUF](https://huggingface.co/unsloth/Inkling-2-Small-GGUF) `*IQ1_S*.gguf` | see the model page |
| `IQ1_M` | [llama.cpp](../runtimes/llama_cpp.py) | [unsloth/Inkling-2-Small-GGUF](https://huggingface.co/unsloth/Inkling-2-Small-GGUF) `*-IQ1_M.gguf` | see the model page |
| `IQ2_XXS` | [llama.cpp](../runtimes/llama_cpp.py) | [unsloth/Inkling-2-Small-GGUF](https://huggingface.co/unsloth/Inkling-2-Small-GGUF) `*IQ2_XXS*.gguf` | see the model page |
| `Q2_K_XL` | [llama.cpp](../runtimes/llama_cpp.py) | [unsloth/Inkling-2-Small-GGUF](https://huggingface.co/unsloth/Inkling-2-Small-GGUF) `*Q2_K_XL*.gguf` | see the model page |

After `start`, the base URL is `http://localhost:8080/v1` (or your `--port`). The model id is `inkling-2-small`.

llama.cpp: `--ctx N` sets the context size, `--ngl N` the layers on the GPU (default: all), and anything after `--` goes to `llama-server` as it is.

## Notes

- A very large model even at 1-2 bits: check the file sizes on the model page before `pull`; the loader does not know them, so its disk check only looks at the space free now.

Numbers for this model, where we have them: [benchmarks](../../benchmarks/). All commands and settings: [loaders README](../README.md).
