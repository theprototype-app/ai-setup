# Troubleshooting

The errors people actually hit when they connect a model or an agent to theprototype.
Each entry: what you see, why, the fix.

All addresses below are placeholders: `192.0.2.10` and `gateway.example.com` stand for your own.

## The browser says "Authorization is not allowed" (CORS preflight fails)

You see, in the browser console: `Request header field authorization is not allowed by
Access-Control-Allow-Headers in preflight response`, although the server answers
`Access-Control-Allow-Headers: *`.

Why: in the Fetch standard the wildcard `*` in `Access-Control-Allow-Headers` does **not** cover the
`Authorization` header. It has to be named, or echoed back.

Fix: answer the preflight with the headers the browser asked for, or list them, including
`Authorization`:

```
Access-Control-Allow-Headers: Authorization, Content-Type
```

The [gateway](gateway/) does this for you (it echoes `Access-Control-Request-Headers`).
If the page is public (https) and the model is on a private address, Chrome also asks
`Access-Control-Request-Private-Network: true`; answer `Access-Control-Allow-Private-Network: true`.

## The app's AI settings say "Could not reach" although the server is up

The in-app Custom provider shows the same "Could not reach" for a server that is down and for a CORS
refusal. If `curl https://your-server/v1/models` answers from the same machine, it is almost always CORS:
open the browser console and look for a CORS line, then see the section above.

## "Could not reach the speech server" for a server in your home network

You see, in Settings ▸ AI ▸ Voice (voice typing or spoken replies): *Could not reach the speech server — a
network, certificate or CORS problem*, while the same address opens fine as a page on that device.

Why, in the order to check:

1. **`http://` address.** The app is `https://theprototype.app`; the browser blocks an `http://192.0.2.25:…`
   call from it (mixed content) before it is sent. Serve HTTPS with a certificate the device already trusts:
   a real one for a name that points to the home address. See [voice/lan-server.md](voice/lan-server.md).
2. **CORS.** The server must allow `https://theprototype.app` and answer the preflight, with
   `Access-Control-Allow-Private-Network: true`. Check with the `curl -X OPTIONS` line in
   [voice/lan-server.md](voice/lan-server.md#check-it).
3. **Chrome's Local Network Access permission.** A page calling an address in your home network needs the
   person's permission. Desktop Chrome asks ("wants to access other devices on your local network"):
   press Allow. **Android Chrome may not ask at all**, and the site's own controls (the icon left of the
   address) have no local network line. The request is then refused inside the browser and never reaches
   the server (its log shows nothing). Allow it here instead:

   Chrome ▸ ⋮ ▸ **Settings ▸ Site settings ▸ Local network** → keep "Sites can ask…", and make sure
   `https://theprototype.app` is listed under **Allowed** (tap it and choose Allow if it is under Blocked).
   Reload the app and press Test.

   Seen with Chrome 158 on Android (December 2026). Local Network Access is new in Chrome: the setting's
   name and place may change with Chrome updates, and the checks may get stricter. If voice stops after an
   update, look for "Local network" (or "Local network access") in Site settings first.

To tell 1–3 apart on the device: open `https://voice.lan.example.com:8606/v1/models` as a page. If it shows
a JSON list, the name, the certificate and the network are fine, and it is 2 or 3.

## "fetch failed" or "unable to verify the first certificate" in an agent (Node)

You see: `UNABLE_TO_VERIFY_LEAF_SIGNATURE`, `self-signed certificate in certificate chain`, or a bare
`fetch failed`, only from a command-line agent. The browser is fine.

Why: your gateway uses a certificate from its own private CA, and you added that CA to the operating
system's store (on Windows: "Trusted Root Certification Authorities"). Browsers read that store.
Node does **not**: it ships its own list of CAs.

Fix: point Node at the CA file (PEM) before you start the agent:

```
# macOS / Linux
export NODE_EXTRA_CA_CERTS=/path/to/gateway-root.pem
# Windows (PowerShell)
$env:NODE_EXTRA_CA_CERTS = "C:\path\to\gateway-root.pem"
```

It must be set in the environment of the process that runs Node (the agent, Claude Code, OpenCode),
not in a shell you started afterwards. Never turn certificate checks off (`NODE_TLS_REJECT_UNAUTHORIZED=0`).

## 404 or 400 "model not found" / "model not served here"

Why: the model id is a string that must match **exactly** what the server lists, including the
organisation prefix, case, and quantisation suffix. `Qwen3-27B-4bit` is not `mlx-community/Qwen3-27B-4bit`.

Fix: ask the server what it serves and copy the id from the answer:

```
curl -s https://gateway.example.com:8443/v1/models -H "Authorization: Bearer $KEY"
```

A gateway with a model allow-list (as in [gateway/](gateway/)) refuses every other id with a 400 that
lists the allowed ones.

## 429 "too many failed keys"

Why: the gateway counts wrong keys per client address; five in five minutes blocks that address for
fifteen minutes. A stale key in an agent's config that retries in a loop reaches five quickly.

Fix: stop the client, fix the key (check for a trailing newline or a space; the gateway log shows the
length it received, never the key), wait out the block. Do not restart the gateway to clear it
unless you own the machine and mean to.

## 401 "missing or wrong API key"

Check, in order: the header is `Authorization: Bearer <key>` (not `x-api-key`); the key has no quote
characters or line break in it; the key file on the server has mode 600 and the server re-read it
after you changed it.

## "localhost" does not work from another machine

Why: `localhost` always means the machine the client runs on. From a laptop, `http://localhost:8000`
is the laptop. From a page on https://theprototype.app, it is your own computer, not the server.

Fix: use the server's address (`https://192.0.2.10:8443`, or a name that resolves to it). If the
model runs on the same machine as the browser, `http://localhost` is the simplest setup and needs no gateway;
see [local-models/](local-models/).

## The browser blocks http://localhost from the https page

Ollama and similar servers refuse cross-origin calls by default. Allow the app's origin:

```
OLLAMA_ORIGINS=https://theprototype.app ollama serve
```

(or `OLLAMA_ORIGINS="*"` while testing on one machine). Other servers have a similar CORS flag; if
yours has none, put the [gateway](gateway/) in front.

## The model answers but the scene does not change

A tool-calling agent needs a model that supports function calling. Small or non-instruct models
answer in prose and never call a tool. Try a larger instruct model, and check that the server's chat
template supports tools (for llama.cpp: `--jinja`; for vLLM: `--enable-auto-tool-choice --tool-call-parser <name>`).

## gpt-oss answers but never calls a tool

gpt-oss writes tool calls in its own "harmony" format. A server that does not parse it passes the call
through as text, so the agent sees no tool call. Use a server that parses it (llama.cpp with `--jinja`,
vLLM with `--tool-call-parser openai`), or a small proxy in front that turns harmony calls into OpenAI
`tool_calls`. mlx-lm had no harmony parser when this was written.

## An agent compacts or re-lists the scene after every turn

The agent's context limit is set smaller than the model's real window, so it summarises after each turn
and forgets what it built. Set the real window, see [OpenCode](agents/opencode.md#set-the-models-real-context-window).

## The first agent start is slow or downloads a browser

`@theprototype/agent` uses a headless Chromium, about 100 MB, downloaded once, unless Chrome, Edge or
Chromium is installed. Node 20 or newer is required.

## Voice: the mic or the spoken reply says "Could not reach"

Same as above, with the voice services: check them first, then CORS.

```
curl -s http://127.0.0.1:8606/health     # speech to text; {"ok":true,...}
curl -s http://127.0.0.1:8607/health     # text to speech; "piper_up":true when Piper answers too
```

If either does not answer, `voice-start` (or `systemctl --user start ...` on Linux) and read the log in
`$VOICE_HOME/logs/`. If they answer, the browser is refusing: the services reply to the preflight for a
public page calling a local address (`Access-Control-Allow-Private-Network`); if you limited
`VOICE_ALLOW_ORIGINS`, the page's origin has to be in that list. See [voice/](voice/).

## Voice: the first answer is slow, later ones are fast

A model is loaded the first time it is used (1 to 5 seconds, Qwen3-TTS more) and dropped when it has been
idle, to give the memory back. Load the ones you use ahead of time with `voice-profile <name>`; it loads
its models and unloads the rest. Raise `VOICE_IDLE_*_S` in the agent's plist to keep a model longer.

## Voice: a service on a Mac answers three times slower than the same command in a terminal

A LaunchAgent with `ProcessType` `Background` is run on the slow cores. For a service that answers
requests, use `Interactive` (or leave the key out). Piper went from about 150 ms to about 45 ms for one
sentence after this change; the install script in [voice/mac](voice/mac/) already writes `Interactive`.
