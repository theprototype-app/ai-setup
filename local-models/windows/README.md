# Windows: Ollama and LM Studio

## Ollama

Install from ollama.com, then set the allowed origin (PowerShell, once, then restart Ollama from the tray):

```
setx OLLAMA_ORIGINS "https://theprototype.app"
ollama pull EXAMPLE-MODEL
```

Base URL: `http://localhost:11434/v1`. Model id: the tag from `ollama list`.

## LM Studio

Developer tab, load a model, Start Server. Turn on "Enable CORS". Default base URL
`http://localhost:1234/v1`; the model id is shown in the server panel, copy it from there.

## Using it from another PC

`localhost` on the other PC is that PC. Use the [gateway](../../gateway/) and give clients its address.
If a Node agent (Claude Code, OpenCode, the agent repl) must trust the gateway's private CA, Windows' own
certificate store is not enough: set `NODE_EXTRA_CA_CERTS`, see [troubleshooting](../../troubleshooting.md).
`sample-config.ps1` shows the variables.
