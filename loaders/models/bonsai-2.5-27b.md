# Ternary Bonsai 2.5 27B

<!-- written by gen-pages.py from models.json: edit that file, not this page -->

```
ai-model bonsai-2.5-27b pull
ai-model bonsai-2.5-27b start      # then: status, health, stop
```

| `--quant` | runtime | files from | download |
|---|---|---|---|
| `Q2_0` (default) | [llama.cpp](../runtimes/llama_cpp.py) | [prism-ml/Ternary-Bonsai-2.5-27B-GGUF](https://huggingface.co/prism-ml/Ternary-Bonsai-2.5-27B-GGUF) `*-Q2_0.gguf` | 7.7 GB |
| `PTQ1_0` | [llama.cpp, PrismML fork](../runtimes/llama_cpp_prism.py) | [prism-ml/Ternary-Bonsai-2.5-27B-GGUF](https://huggingface.co/prism-ml/Ternary-Bonsai-2.5-27B-GGUF) `*PTQ1_0*.gguf` | 6.0 GB |
| `mlx-2bit` | [mlx-lm (Apple silicon)](../runtimes/mlx_lm.py) | [prism-ml/Ternary-Bonsai-2.5-27B-mlx-2bit](https://huggingface.co/prism-ml/Ternary-Bonsai-2.5-27B-mlx-2bit) `*` | see the model page |

After `start`, the base URL is `http://localhost:8080/v1` (or your `--port`). The model id is `bonsai-2.5-27b` / `prism-ml/Ternary-Bonsai-2.5-27B-mlx-2bit`.

llama.cpp: `--ctx N` sets the context size, `--ngl N` the layers on the GPU (default: all), and anything after `--` goes to `llama-server` as it is.

## Notes

- All packings hold the same ternary weights; they differ in file size and in which runtime reads them.
- **Q2_0** runs on stock llama.cpp, build b11556 or newer. An older build loads the file without an error and writes wrong output.
- **PTQ1_0** (the smallest file) needs [PrismML's llama.cpp fork](https://github.com/PrismML-Eng/llama.cpp): set `AI_MODEL_LLAMA_SERVER_PRISM` to its `llama-server`.
- **mlx-2bit** was run in its own mlx-lm venv: set `AI_MODEL_MLX_SERVER_BONSAI` if your default mlx-lm does not load it.
- Reasoning is on by default; the bench numbers were taken with thinking off.

Numbers for this model, where we have them: [benchmarks](../../benchmarks/). All commands and settings: [loaders README](../README.md).
