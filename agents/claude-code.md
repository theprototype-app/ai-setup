# Claude Code

```
claude mcp add theprototype -- npx -y @theprototype/agent mcp 'https://theprototype.app/#INVITE'
```

Replace the link with your own invite (or your plain session link: the agent knocks and you press Approve in the app).
Then ask for something: "build a campfire with six rocks and a flickering light".

Already-running Claude Code, no restart:

```
npx -y @theprototype/agent serve --port 8765
claude mcp add --transport http theprototype http://127.0.0.1:8765/mcp
```

If Claude Code runs on a machine whose gateway uses a private CA, set `NODE_EXTRA_CA_CERTS` first
([troubleshooting](../troubleshooting.md)).
