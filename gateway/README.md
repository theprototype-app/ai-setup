# Gateway: share one model on your network

For a model on one machine and clients on others. Two small pieces, both bound to the loopback address:

```
client --HTTPS--> Caddy :8443 --> local-ai-auth.py :8662 --> model server :8610
```

- [Caddyfile](Caddyfile): HTTPS, only the two model routes, a client-address allow-list, explicit CORS answers.
- [local-ai-auth.py](local-ai-auth.py): a Bearer key from a file, a rate limit on failed keys, a model allow-list. Python 3 standard library only.

## What it fixes

- **CORS:** the preflight is answered by Caddy, echoing the requested headers (so `Authorization` is covered) and
  adding `Access-Control-Allow-Private-Network` (see [troubleshooting](../troubleshooting.md)).
- **Open model loading:** model servers such as mlx-lm load any model a client names. The allow-list refuses every
  id but yours.
- **Key guessing:** 5 wrong keys in 5 minutes block that address for 15 minutes (429).
- **Reach:** other routes (admin pages, chat UIs) are a 404 on this port.

## Set up

1. Start your model server on `127.0.0.1:8610`.
2. Create the key file and keep it private. Show it as a path and mode only; never paste it into chats or commits:
   ```
   mkdir -p ~/.config/local-ai && umask 077 && openssl rand -hex 24 > ~/.config/local-ai/key
   chmod 600 ~/.config/local-ai/key
   ```
   The helper refuses to start answering if the file is readable by others.
3. Edit `ALLOW` and `UPSTREAM` in `local-ai-auth.py`; run `python3 -I local-ai-auth.py`.
4. Edit the client ranges in `Caddyfile` to your own network; run `LAN_IP=192.0.2.10 caddy run --config Caddyfile`.
5. Copy Caddy's root certificate to each client; for Node agents set `NODE_EXTRA_CA_CERTS`.
6. Test: `curl --cacert root.pem https://192.0.2.10:8443/v1/models -H "Authorization: Bearer $(cat ~/.config/local-ai/key)"`.

Keep the key on as few machines as you can, and rotate it by replacing the file (the helper re-reads it).

## Not for the open internet as it is

This gateway assumes a trusted network or a VPN. For reaching it from elsewhere see
[cloudflare-tunnel.md](cloudflare-tunnel.md), and its conditions.
