# Option: Cloudflare Tunnel

A tunnel lets people outside your network reach the gateway without opening a port. It also puts a model on
the internet, so these conditions apply. Skip any one and do not do it.

## Conditions

1. **Identity in front.** Put Cloudflare Access (an identity login: your own accounts, an email allow-list) in
   front of the hostname. Nobody reaches the gateway without signing in first.
2. **The key behind it.** The gateway's Bearer key stays on. Access is the first lock, the key the second.
3. **Only the model route.** Publish the model API (`/v1/models`, `/v1/chat/completions`) and nothing else.
   Never a chat UI such as Open WebUI, never an admin or management route, never a whole machine.
4. **Rate limit on.** Keep the failed-key limit in the helper, and add a Cloudflare rate-limiting rule.
5. **Allow-list stays.** The model allow-list still names one model.
6. **Not on a machine that holds credentials.** Do not do this on a computer that has your cloud logins, SSH keys,
   password manager, source repositories or anything you cannot afford to lose. Use a separate machine or a
   separate user and VM. If the model server or helper has a bug, this is what is exposed.

## Quick tunnel (a trial, no account)

```
cloudflared tunnel --url https://localhost:8443 --no-tls-verify
```

It prints a random `https://RANDOM.trycloudflare.com` address. There is no Access login on a quick tunnel, so this
fails condition 1: use it only for a minutes-long test with a throwaway key, then stop it.
`--no-tls-verify` is acceptable only because the target is `localhost`.

## Named tunnel (what to keep)

```
cloudflared tunnel login
cloudflared tunnel create model-gateway
cloudflared tunnel route dns model-gateway models.example.com
```

`config.yml`:

```
tunnel: model-gateway
credentials-file: /path/to/TUNNEL-ID.json     # mode 600
ingress:
  - hostname: models.example.com
    path: ^/v1/(models|chat/completions)$
    service: https://localhost:8443
    originRequest:
      originServerName: gateway.example.com
      caPool: /path/to/gateway-root.pem
  - service: http_status:404
```

Then in the Cloudflare dashboard, Zero Trust, Access: add an application for `models.example.com` with a policy
that allows only your own identities. Agents behind it need a service token or a signed-in browser; the Bearer key
is sent as usual.
