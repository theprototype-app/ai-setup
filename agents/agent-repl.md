# The agent repl

`repl` drives the scene from your own OpenAI-compatible endpoint, a local model or the [gateway](../gateway/), and
answers what people type in the app's AI assistant window.

```
npx @theprototype/agent repl 'https://theprototype.app/#INVITE' \
  --api-url http://localhost:8000/v1 --api-key none --model EXACT-MODEL-ID
```

Or with environment variables: `AGENT_API_URL`, `AGENT_API_KEY`, `AGENT_MODEL`.
Through the gateway: `--api-url https://gateway.example.com:8443/v1 --api-key "$(cat ~/.config/local-ai/key)"`,
with `NODE_EXTRA_CA_CERTS` set if the gateway has a private CA.

Slash commands in the terminal: `/status`, `/tools`, `/raw <tool> <json>`, `/quit`.
The model id must match what `/v1/models` lists ([troubleshooting](../troubleshooting.md)).

## Limits today

- A turn stops after 12 model calls. A slow local model may need several turns for one build: type
  `continue` to go on.
- The repl gives the model no screenshot tool (the MCP mode does), so the model checks its work from the scene
  listing only.

Both are being worked on; this page says when they change.
