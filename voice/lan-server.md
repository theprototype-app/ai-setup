# Voice servers on another computer in your home network (HTTPS)

Run speech to text and spoken replies on one computer at home (a small PC, a NAS, a mini server) and use
them from every phone, tablet and laptop on the same Wi-Fi or VPN. No GPU is needed: the models below run
on a laptop-class CPU.

Addresses here are placeholders: `192.0.2.25` stands for the server's address in your home network and
`voice.lan.example.com` for a name in a domain you own.

## What the app needs

The app only speaks HTTP to two OpenAI-style endpoints (the full contract is in [README.md](README.md#the-two-endpoints-what-any-server-must-answer)):

| job | request | answer |
|---|---|---|
| voice typing (speech to text) | `POST {base}/audio/transcriptions`, multipart `file`, `model`, optional `language` | `{"text": "..."}` |
| spoken replies (text to speech) | `POST {base}/audio/speech`, JSON `model`, `input`, `voice`, `speed`, `response_format` | the audio (`wav` is fine) |

Also answer `GET {base}/models` and `GET {base}/audio/voices`: the settings page uses them for its lists.

Hands-free mode needs **both**: a voice typing server and a speech **server** for the replies (the
browser's own voice is not enough for it).

## Models that work well on a CPU

Measured on an 8-core laptop CPU (Ryzen 5 7430U), one short sentence, the model already loaded:

| model | job | languages | time | package |
|---|---|---|---:|---|
| GigaAM v3 (`gigaam-v3-e2e-rnnt`, ONNX) | speech to text | Russian | about 0.2 s | `onnx-asr` |
| Whisper small (int8) | speech to text | any | about 3.5 s | `faster-whisper` |
| Whisper large-v3-turbo (int8) | speech to text | any | about 17 s: too slow on a CPU | `faster-whisper` |
| Piper (`irina`, `dmitri`, `lessac` medium voices) | text to speech | Russian, English | 0.1 to 0.2 s | `piper-tts` |

The first request after a model was idle takes 1 to 2 s more while it loads. Unload idle models if the
computer does other work.

Piper's code is GPL-3.0: keep it in its own process, as the [Mac setup](mac/README.md) does.

## HTTPS is required

The app runs on `https://theprototype.app`. A browser will not call `http://192.0.2.25:8606` from it
(mixed content), and a certificate made by yourself is not trusted by phones unless you install it on each
one. Use a real certificate for a name that points to the home address:

1. In a domain you own, add a DNS **A record** `voice.lan.example.com` → `192.0.2.25`, DNS only (no proxy).
   It is a private address: the name works only inside your network or over your VPN. Nothing is opened to
   the internet.
2. Get a Let's Encrypt certificate with the **DNS-01** challenge (the server does not need to be reachable
   from the internet). For example with [lego](https://go-acme.github.io/lego/) and Cloudflare DNS:

   ```
   CF_DNS_API_TOKEN=<a token with Zone DNS:Edit> \
     lego run --path ./lego --accept-tos --dns cloudflare -d voice.lan.example.com --renew-days 30
   ```

   Keep the DNS token on one admin machine and copy only the certificate and its key to the voice server.
   Run the same command weekly (a timer or a scheduled task): it renews 30 days before the end.
3. Serve both ports with it, for example `uvicorn ... --ssl-certfile voice.lan.example.com.crt --ssl-keyfile voice.lan.example.com.key`.
   Keep the key readable only by the account that runs the server.

Then in the app, Settings ▸ AI ▸ Voice:

- Voice typing: Self-hosted, Base URL `https://voice.lan.example.com:8606/v1`, model `gigaam-v3` (or `whisper-small`).
- Spoken replies: engine "Mac/PC lab", Base URL `https://voice.lan.example.com:8607/v1`, models and voices per language.

## CORS and the local network check

A page on `https://theprototype.app` calling a server in your home network is a cross-origin request to a
*local* address. The server must:

- answer the preflight (`OPTIONS`) with `Access-Control-Allow-Origin: https://theprototype.app` (echo the
  allowed origin, not `*`, when a key is sent), `Access-Control-Allow-Methods: GET, POST, OPTIONS` and
  `Access-Control-Allow-Headers` with what was asked (`authorization, content-type`);
- add `Access-Control-Allow-Private-Network: true` (older Chrome versions asked for it on the preflight);
- refuse other origins (a list, not `*`), so that no other web page can use your microphone server.

`vcommon.py` in [mac/server](mac/server/) does exactly this and can be reused.

The browser also asks the **person**: Chrome's *Local Network Access* permission. Desktop Chrome shows a
prompt ("wants to access other devices on your local network"): press Allow. Android Chrome may show no
prompt at all: see [troubleshooting](../troubleshooting.md#could-not-reach-the-speech-server-for-a-server-in-your-home-network).

## Keep it in the home network

- Firewall: open the two ports only to your local subnet and your VPN range.
- Start the servers at boot (a systemd user unit on Linux, see [linux-nvidia](linux-nvidia/README.md); a
  scheduled task at startup on Windows), and restart them if they stop.
- Never forward the ports on the router and never put the server behind a public tunnel: it has no sign-in.

## Check it

From any machine in the network:

```
curl https://voice.lan.example.com:8607/v1/models
curl https://voice.lan.example.com:8607/v1/audio/speech -H 'Content-Type: application/json' \
  -d '{"model":"piper-lessac","input":"Hello there."}' -o hello.wav
curl https://voice.lan.example.com:8606/v1/audio/transcriptions -F file=@hello.wav -F model=whisper-small
curl -si -X OPTIONS https://voice.lan.example.com:8606/v1/audio/transcriptions \
  -H 'Origin: https://theprototype.app' -H 'Access-Control-Request-Method: POST' \
  -H 'Access-Control-Request-Headers: authorization' | grep -i access-control
```

Then press **Test** in Settings ▸ AI ▸ Voice on each device.
