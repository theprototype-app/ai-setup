# Gateway: share one model on your network

For a model on one machine and clients on others. Two small pieces, both bound to the loopback address:

```
client --HTTPS--> Caddy :8443 --> local-ai-auth.py :8662 --> model server :8610
```

- [Caddyfile](Caddyfile): HTTPS, only the two model routes, a client-address allow-list, explicit CORS answers.
- [local-ai-auth.py](local-ai-auth.py): a Bearer key per client, a rate limit on failed keys, a model allow-list,
  and a route from each model id to the local server that serves it. Python 3 standard library only.
- [gateway-keys.py](gateway-keys.py): makes, replaces and removes those keys.

## What it fixes

- **CORS:** the preflight is answered by Caddy, echoing the requested headers (so `Authorization` is covered) and
  adding `Access-Control-Allow-Private-Network` (see [troubleshooting](../troubleshooting.md)).
- **Same machine, no Caddy:** a page in a browser on the machine that runs the helper can call it directly at
  `http://localhost:8662/v1`: the helper answers the preflight itself and sends the CORS header on every answer.
  The key is needed all the same.
- **Open model loading:** model servers such as mlx-lm load any model a client names. The allow-list refuses every
  id but yours.
- **Key guessing:** 5 wrong keys in 5 minutes block that address for 15 minutes (429).
- **Reach:** other routes (admin pages, chat UIs) are a 404 on this port.

## Set up

1. Start your model server on `127.0.0.1:8610`.
2. Make one key for each client (an app, a tool, a person). The key is 32 random bytes; it is written to a
   private file and never shown:
   ```
   python3 -I gateway-keys.py add my-laptop      # -> ~/.config/local-ai/clients/my-laptop.key (mode 600)
   ```
   The server keeps only a SHA-256 of each key in `~/.config/local-ai/keys.json` (mode 600), and refuses to answer
   if that file is readable by others. Never paste a key into chats or commits.
3. List your models in `~/.config/local-ai/models.json`, then run `python3 -I local-ai-auth.py`:
   ```
   {"models": [{"id": "EXACT-MODEL-ID", "upstream": "127.0.0.1:8610"},
               {"id": "ANOTHER-MODEL-ID", "upstream": "127.0.0.1:8611"}]}
   ```
   Upstreams must be on the loopback address. A listed model whose server is not running answers 503; the gateway
   never starts or loads a model. (Without this file, `ALLOW` and `UPSTREAM` in the script are used.)
4. Edit the client ranges in `Caddyfile` to your own network; run `LAN_IP=192.0.2.10 caddy run --config Caddyfile`.
5. Copy Caddy's root certificate to each client; for Node agents set `NODE_EXTRA_CA_CERTS`.
6. Test: `curl --cacert root.pem https://192.0.2.10:8443/v1/models -H "Authorization: Bearer $(cat ~/.config/local-ai/clients/my-laptop.key)"`.

## Keys

| | |
|---|---|
| New client | `gateway-keys.py add NAME` (`--models ID,ID` limits it to some models) |
| Replace a key | `gateway-keys.py rotate NAME`: the old key stops at once, other clients are not touched |
| Remove a client | `gateway-keys.py revoke NAME` |
| Who has a key | `gateway-keys.py list` (names and dates, never a key) |

The helper re-reads the keys file by itself, so none of these needs a restart. Copy `clients/NAME.key` to that
client over a channel you trust, then delete it on the server if you do not need it there. The log shows which key
name made each call. A single key in `~/.config/local-ai/key` (the earlier setup) still works, as the key `legacy`;
delete that file once every client has its own key.

Check: `python3 -m unittest test_gateway` in this folder.

## Not for the open internet as it is

This gateway assumes a trusted network or a VPN. For reaching it from elsewhere see
[cloudflare-tunnel.md](cloudflare-tunnel.md), and its conditions.
