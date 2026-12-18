# Local models

Run an open model on your own computer and use it from theprototype.
To pull, start, check and stop the models measured in the benchmarks with one command, see [loaders/](../loaders/).

## Same machine = simplest

The model server and the browser are on the same computer. The app talks to `http://localhost:<port>/v1`
directly. No gateway, no key, no certificate. The only setup is letting the app's origin call the server
(CORS), see each page.

In the app, add an OpenAI-compatible provider with the base URL below and the exact model id the server lists
(`curl http://localhost:<port>/v1/models`).

## From another machine

A model on a different computer (a desktop with a big GPU, a Mac Studio) is reached by its address, never
`localhost`. Do not bind a model server to your network as it is; put the [gateway](../gateway/) in front
(key, model allow-list, rate limit, CORS). See [troubleshooting](../troubleshooting.md).

| OS | servers |
|---|---|
| [mac](mac/) | MLX (mlx-lm), Ollama |
| [windows](windows/) | Ollama, LM Studio |
| [linux](linux/) | vLLM, llama.cpp |

Pick a model that supports tool calling: an agent that builds a scene calls tools, and a model that cannot
will only talk.

Which one: [benchmarks](../benchmarks/) has a short answer per machine size. In short: Qwen3.8 27B (thinking
off) or Qwen3.6 35B-A3B (thinking on) on a 24–32 GB machine; avoid Llama 3.3/4 and MiniMax for agent work.
