# Inkling-Small (MLX)

<!-- written by gen-pages.py from models.json: edit that file, not this page -->

```
ai-model inkling-small pull
ai-model inkling-small start      # then: status, health, stop
```

| `--quant` | runtime | files from | download |
|---|---|---|---|
| `mlx-2bit` (default) | [Inkling loader + thin server (Apple silicon)](../runtimes/inkling_mlx.py) | [mlx-community/Inkling-Small-mlx-2bit](https://huggingface.co/mlx-community/Inkling-Small-mlx-2bit) `*` | see the model page |
| `mlx-mxfp4` | [Inkling loader + thin server (Apple silicon)](../runtimes/inkling_mlx.py) | [mlx-community/Inkling-Small-mxfp4](https://huggingface.co/mlx-community/Inkling-Small-mxfp4) `*` | see the model page |

After `start`, the base URL is `http://localhost:8080/v1` (or your `--port`). The model id is `mlx-community/Inkling-Small-mlx-2bit` / `mlx-community/Inkling-Small-mxfp4`.

## Notes

- mlx-lm cannot load this model. The model repository ships its own loader (`inkling_mlx/`); `ai-model` starts [inkling_openai_server.py](../inkling_openai_server.py), a thin OpenAI-compatible server around it.
- Needs a Python with `mlx`, `mlx-lm` and `transformers`: set `AI_MODEL_INKLING_PYTHON`.
- Limits of the thin server: greedy decoding (temperature is ignored), text only, one request at a time, and tool calls come back as plain text. That is enough for a chat and a speed check, **not** for an agent that builds a scene.
- `--ctx N` makes the server refuse a prompt plus reply above N tokens.
- Not yet run on a Mac by us: the HTTP layer is tested, the model path is not.

Numbers for this model, where we have them: [benchmarks](../../benchmarks/). All commands and settings: [loaders README](../README.md).
