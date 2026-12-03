# Linux: vLLM and llama.cpp

## vLLM (NVIDIA GPU)

```
pip install vllm
vllm serve EXAMPLE-ORG/EXAMPLE-MODEL --host 127.0.0.1 --port 8000 \
  --enable-auto-tool-choice --tool-call-parser PARSER \
  --allowed-origins '["https://theprototype.app"]'
```

Base URL: `http://localhost:8000/v1`. Pick the tool-call parser that matches the model family (a wrong one, such as `hermes` for a model that emits XML calls, produces mangled tool calls)
(the vLLM docs list them). `sample-vllm.service` runs it under systemd.

## llama.cpp

```
llama-server -m /path/to/EXAMPLE-MODEL.gguf --host 127.0.0.1 --port 8080 --jinja -c 16384
```

Base URL: `http://localhost:8080/v1`. `--jinja` turns on the model's chat template, which tool calling needs.

Both bind to 127.0.0.1. For another machine use the [gateway](../../gateway/).
