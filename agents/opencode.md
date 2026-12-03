# OpenCode, limited to the scene

[OpenCode](https://opencode.ai) can use any OpenAI-compatible endpoint and any MCP server. This setup lets it
use your model and the scene tools of theprototype, and nothing else: no shell, no file edits, no web.

Copy [opencode.json](opencode.json) to your project folder (or `~/.config/opencode/opencode.json`), then change the
base URL, the model id, and the invite link. Key names can differ between OpenCode versions; check the
[OpenCode config reference](https://opencode.ai/docs/config) if a key is reported as unknown.

The key is read from the environment, never written into the file:

```
export LOCAL_AI_KEY="$(cat ~/.config/local-ai/key)"     # the key file is mode 600
export NODE_EXTRA_CA_CERTS=/path/to/gateway-root.pem    # only if the gateway has a private CA
opencode
```

Why `NODE_EXTRA_CA_CERTS`: Node ignores the operating system's certificate store, see
[troubleshooting](../troubleshooting.md).

For a model on the same machine, use `http://localhost:PORT/v1`, drop the `apiKey` line, and skip the CA variable.

## Set the model's real context window

Set `limit.context` to the window your server actually gives the model (the sample says 131072; use your
server's `--ctx-size` / `max_model_len`, or the model's own limit, whichever is smaller), and
`limit.output` to what it may write in one answer.

Why it matters: theprototype's scene tool list alone is a large share of a small window. If OpenCode thinks the
window is smaller than it is, it summarises ("compacts") the conversation after almost every turn. After each
summary the model has lost the tool names and what it built, so it lists the whole scene again and asks you
again. Measured: with 32768 set for a model that supports 262144, a "ground and a rock" took about 25 minutes,
16 compactions of 45-90 s each and 109 scene listings. With the real window it is one build.

## Thinking models

Qwen-style models with thinking on can spend their whole output budget thinking on a long prompt and never call
a tool (0 of 3 builds finished in our test). For building, turn thinking off in the server or the model's
chat template, or raise `limit.output` well above 8192.
