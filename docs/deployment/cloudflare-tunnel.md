---
title: Cloudflare Tunnel
description: Publish EmailEngine through a Cloudflare Tunnel without open inbound ports, protect the admin interface with Cloudflare Access, and know the limits
sidebar_position: 8
---

# Publishing EmailEngine Through a Cloudflare Tunnel

With a [Cloudflare Tunnel](https://developers.cloudflare.com/tunnel/), the `cloudflared` program on your server opens a connection to Cloudflare, and Cloudflare sends the requests for your hostname through it. The server needs no open inbound port, no public IP address and no TLS certificate. It takes the place of a [reverse proxy](/docs/deployment/nginx-proxy).

You need a running EmailEngine and a domain in your Cloudflare account. The examples use `emailengine.example.com`.

Statements about Cloudflare on this page were checked against its documentation on 2026-12-28.

## What Works Through a Tunnel

| Feature | Through a tunnel |
|---------|------------------|
| API, admin interface, hosted authentication forms, OAuth2 redirects, tracking | Yes |
| Event streams: the admin interface, `GET /v1/changes`, `/mcp` | Yes. Cloudflare closes a response after [125 seconds without data](https://developers.cloudflare.com/fundamentals/reference/connection-limits/), and EmailEngine sends a keep-alive every 90 seconds |
| Uploads | Up to [100 MB per request](https://developers.cloudflare.com/workers/platform/limits/) on the Free and Pro plans. EmailEngine accepts 50 MB by default |
| API calls that take longer than 125 seconds to answer | No. Cloudflare answers `524`. Send them to EmailEngine directly |
| [SMTP server](/docs/sending/smtp-interface) and [IMAP proxy](/docs/receiving/imap-proxy-server) | No. Mail clients cannot use a tunnel. Give these listeners a hostname that points to the server itself |

## 1. Create the Tunnel

1. In the [Cloudflare dashboard](https://dash.cloudflare.com/), open **Networking** > **Tunnels** and create a tunnel
2. Copy the tunnel token. Anyone who has it can run the tunnel, so treat it like a password

## 2. Run cloudflared

**On the server**, next to a binary or source installation, [install cloudflared](https://developers.cloudflare.com/tunnel/downloads/) and register it as a service:

```bash
sudo cloudflared service install "$TUNNEL_TOKEN"
```

**With the [official Compose file](/docs/installation/docker#docker-compose-recommended)**, add the token to `.env` as `TUNNEL_TOKEN=...`, and create `docker-compose.override.yml`:

```yaml
services:
  cloudflared:
    image: cloudflare/cloudflared:latest
    restart: unless-stopped
    command: tunnel --no-autoupdate run
    environment:
      TUNNEL_TOKEN: ${TUNNEL_TOKEN:?set TUNNEL_TOKEN in .env}
    networks:
      - emailengine-network
```

```bash
docker compose up -d
```

`cloudflared` connects out to port 7844, over UDP or TCP. Open it if the server has an outbound firewall.

## 3. Publish the Hostname

Set the [admin password](/docs/deployment/admin-authentication#admin-password) first. Until it is set, anyone who opens the hostname gets the admin interface.

In the dashboard, open the tunnel, and under **Routes** choose **Add route** > **Published application**:

| Field | Value |
|-------|-------|
| Hostname | `emailengine.example.com` |
| Service URL | `http://localhost:3000`, or `http://emailengine:3000` with Compose |

Cloudflare creates the DNS record.

## 4. Tell EmailEngine About the Tunnel

EmailEngine sees every request coming from `cloudflared`, and finds the address of the client in `X-Forwarded-For`. Name `cloudflared` as the only peer allowed to set that header, in the [environment](/docs/configuration/environment-variables) of EmailEngine, and restart it:

```bash
# cloudflared on the same host
EENGINE_API_PROXY=true
EENGINE_API_PROXY_ADDRESSES=127.0.0.1,::1
```

With Compose, use the subnet of the container network instead, which this command prints:

```bash
docker network inspect emailengine_emailengine-network \
  --format '{{(index .IPAM.Config 0).Subnet}}'
```

Cloudflare adds the client address to the end of the header, and EmailEngine reads it from the end, so a client cannot pass for another address. See [Trusted Proxy Addresses](/docs/configuration/environment-variables#trusted-proxy-addresses).

Then set the **Service URL** under **Configuration** > **General** to `https://emailengine.example.com`, and check the result:

```bash
curl https://emailengine.example.com/health
# {"success":true}
```

Keep port 3000 on `127.0.0.1`, which is the default for the binary and the Compose file. A client that reaches it directly bypasses everything you set up at Cloudflare.

## Protect the Admin Interface With Cloudflare Access

[Cloudflare Access](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/self-hosted-public-app/) asks for a login before a request reaches your server. Create a self-hosted application with the destination `emailengine.example.com/admin` and a policy that names your team. The EmailEngine password, or [single sign-on](/docs/deployment/admin-authentication), still applies after it.

Do not put the whole hostname behind Access. These paths are opened by your application, by mail recipients or by the mail providers, none of which can sign in to Access:

| Path | Used by |
|------|---------|
| `/v1/` | Your application. Protected by [access tokens](/docs/api-reference/access-tokens) |
| `/mcp`, `/.well-known/` | AI agents |
| `/accounts/new` | [Hosted authentication forms](/docs/accounts/hosted-authentication) |
| `/oauth` | OAuth2 redirects and Microsoft Graph notifications |
| `/static/` | Stylesheets and scripts of the public pages |
| `/open.gif`, `/redirect`, `/unsubscribe` | Tracking and unsubscribe links in sent mail |

## Quick Tunnels Are for Testing

`cloudflared tunnel --url http://localhost:3000` publishes a local instance under a random `trycloudflare.com` name, without an account. That is enough to try OAuth2 redirects or Microsoft Graph notifications on a development machine. Quick tunnels do not support event streams, so the admin interface does not update by itself, and the name changes on every start.

## Cloudflare Containers

[Cloudflare Containers](https://developers.cloudflare.com/containers/) can run a container image on Cloudflare itself. They are a poor fit for EmailEngine:

- **No persistent disk.** Redis has to run at another provider, and EmailEngine sends it a command for every message it syncs
- **No guaranteed run time.** Cloudflare can stop an instance whenever it restarts the host. EmailEngine keeps a connection open for every IMAP account, and has to open all of them again
- **No direct access.** Every request passes through a Worker and a Durable Object, which you write and maintain

Run EmailEngine on a [server](/docs/deployment/hosting), and use a tunnel in front of it.

## Troubleshooting

| Symptom | Cause |
|---------|-------|
| Error `1033` | `cloudflared` is not running or not connected. Check `sudo journalctl -u cloudflared` or `docker compose logs cloudflared` |
| `502` | `cloudflared` runs but cannot reach EmailEngine. Check the service URL of the route; in a container, `localhost` is the container itself |
| `524` | EmailEngine took longer than 125 seconds to answer |
| Every request seems to come from the same private address | `EENGINE_API_PROXY_ADDRESSES` does not contain the address `cloudflared` connects from |
| Buttons in the admin interface do nothing | An optimization that rewrites the page. See [CDNs That Rewrite the Page](/docs/deployment/security#csp-and-html-rewriting) |

## See Also

- [Choosing a Host](/docs/deployment/hosting) - Where to run the server behind the tunnel
- [Caddy](/docs/deployment/caddy) and [Nginx](/docs/deployment/nginx-proxy) - Reverse proxies on the server itself
- [Security](/docs/deployment/security) - Access restrictions and the checklist
- [TLS Certificates](/docs/deployment/tls-certificates) - Certificates for the SMTP server and the IMAP proxy
