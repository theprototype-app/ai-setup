# macOS: MLX and Ollama

## MLX (mlx-lm)

Apple-silicon native, usually the fastest on a Mac.

```
python3 -m venv ~/venvs/mlx && . ~/venvs/mlx/bin/activate
pip install mlx-lm
mlx_lm.server --model mlx-community/EXAMPLE-MODEL-4bit --host 127.0.0.1 --port 8610
```

Base URL: `http://localhost:8610/v1`. Model id: exactly the repository id you passed.
The server loads any model a client names from the local cache, so keep it on `127.0.0.1` and, for other machines,
behind the [gateway](../../gateway/) whose allow-list stops that.
Its CORS answer is `Allow-Headers: *`, which does not cover `Authorization` in a browser (see
[troubleshooting](../../troubleshooting.md)); on one machine without a key this does not matter.

## Ollama

```
brew install ollama
OLLAMA_ORIGINS=https://theprototype.app ollama serve
ollama pull EXAMPLE-MODEL
```

Base URL: `http://localhost:11434/v1`. Model id: the tag as `ollama list` prints it.
`sample-config.env` has the same settings as environment variables.

Speech models for voice typing and spoken replies are a separate set of services: see [voice/](../../voice/).
