# ai-setup

Connect any AI to [theprototype.app](https://theprototype.app): local models, command-line agents,
a small gateway for sharing a model on your network, benchmarks, and a troubleshooting page.

Everything here is a template. Hosts, addresses, model ids and key files are placeholders
(`192.0.2.10`, `gateway.example.com`, `/path/to/...`); replace them with your own.

## Where to start

| you want | go to |
|---|---|
| a fix for an error message | [troubleshooting.md](troubleshooting.md) |
| to run a model on your own computer | [local-models/](local-models/) (mac, windows, linux) |
| to pull, start, check and stop those models with one command | [loaders/](loaders/) |
| an agent that builds in your scene | [agents/](agents/) (Claude Code, OpenCode, the agent repl) |
| to talk to the AI and hear it answer (local speech models) | [voice/](voice/) (Mac: scripts and profiles; Linux PC: described) |
| a cloud model for the assistant (Gemini, Groq, Claude): what works, how fast | [hosted/](hosted/) (tested 8 Dec 2026) |
| to use a model from another machine | [gateway/](gateway/) (Caddy plus a key helper), or its Cloudflare Tunnel option |
| numbers across models | [benchmarks/](benchmarks/), or the [bench page with pictures](https://ai.theprototype.app/) |
| to measure a model yourself | [bench/](bench/): one command, speed + memory + the tool test, many bit variants |

The simplest setup is one machine: the model and the browser on the same computer, over
`http://localhost`. Only reach for the gateway when the model lives somewhere else.

## Folder map

```
troubleshooting.md      the errors we hit, and the fix
local-models/
  mac/                  MLX, Ollama
  windows/              Ollama, LM Studio
  linux/                vLLM, llama.cpp
voice/                  speech to text and spoken replies: Mac servers + profiles, Linux/NVIDIA notes
agents/                 Claude Code, OpenCode, the agent repl
gateway/                Caddy config, key helper, Cloudflare Tunnel option
hosted/                 cloud chat models tested with the app: which work, how fast, why others fail
benchmarks/             agent bench across local models and Claude: which model to pick
bench/                  aibench.py: benchmark a model end to end on your own machine
```

## Coming

`connectors/` and `generators/`. Not here yet.

## Related

Skills for agents that work with theprototype live in their own repository:
[theprototype-app/agent-skills](https://github.com/theprototype-app/agent-skills). They are linked, not copied.

## Safety in one paragraph

A model server has no sign-in of its own. Do not expose one to a network without the gateway's key
and allow-list, never put it on the open internet without an identity layer in front, and never run
it on a machine that holds credentials you cannot afford to lose.

## Licence

MIT, see [LICENSE](LICENSE).
