---
title: Caddy Reverse Proxy
description: Put Caddy in front of EmailEngine for automatic HTTPS - the Caddyfile, trusted proxy addresses, access restrictions, and Docker Compose
sidebar_position: 6
---

# Caddy Reverse Proxy Setup

[Caddy](https://caddyserver.com/) gets the TLS certificate for your hostname on its own and renews it, so it needs less configuration than [Nginx](/docs/deployment/nginx-proxy). The [automated installer](/docs/installation/linux#method-1-automated-installer-ubuntudebian) sets it up for you. This page is for the other installation methods.

The examples use the hostname `emailengine.example.com`. It has to point to the server, and ports 80 and 443 have to be reachable from the internet, because Caddy proves control of the hostname through them.

## 1. Install Caddy

Follow the [Caddy documentation](https://caddyserver.com/docs/install) for your distribution. Its packages run Caddy as a systemd service that reads `/etc/caddy/Caddyfile`.

## 2. Configure the Site

Replace the contents of `/etc/caddy/Caddyfile`:

```text
emailengine.example.com {
    # The largest request EmailEngine accepts by default (EENGINE_MAX_BODY_SIZE)
    request_body {
        max_size 50MB
    }

    reverse_proxy 127.0.0.1:3000
}
```

Check the file and load it:

```bash
sudo caddy validate --config /etc/caddy/Caddyfile
sudo systemctl reload caddy
```

Caddy redirects HTTP to HTTPS, passes the `Host` header through, and sets `X-Forwarded-For` itself. It drops an `X-Forwarded-For` that a client sends. The [event streams](/docs/deployment/nginx-proxy#what-emailengine-needs-from-the-proxy) of the admin interface, `GET /v1/changes` and `/mcp` pass through without buffering and without a timeout, so they need no settings.

Do not add security headers in the Caddyfile. EmailEngine sends [its own](/docs/deployment/security#security-headers).

## 3. Tell EmailEngine About the Proxy

Add the address Caddy connects from to the [environment](/docs/configuration/environment-variables) of EmailEngine, and restart EmailEngine:

```bash
EENGINE_API_PROXY=true
EENGINE_API_PROXY_ADDRESSES=127.0.0.1,::1
```

EmailEngine then accepts `X-Forwarded-For` from Caddy only. Without the second line, a client that reaches port 3000 directly can claim any address; see [Trusted Proxy Addresses](/docs/configuration/environment-variables#trusted-proxy-addresses).

Set the **Service URL** under **Configuration** > **General** to `https://emailengine.example.com`, and check the result:

```bash
curl https://emailengine.example.com/health
# {"success":true}
```

## Docker Compose

With the [official Compose file](/docs/installation/docker#docker-compose-recommended), Caddy can run in the same project. Create `docker-compose.override.yml` next to it:

```yaml
services:
  caddy:
    image: caddy:2-alpine
    restart: unless-stopped
    ports:
      - "80:80"
      - "443:443"
    volumes:
      - ./Caddyfile:/etc/caddy/Caddyfile:ro
      - caddy-data:/data
    networks:
      - emailengine-network

volumes:
  caddy-data:
```

In the `Caddyfile`, use the service name as the upstream: `reverse_proxy emailengine:3000`. The `caddy-data` volume keeps the certificates when the container is replaced.

Caddy now connects from the container network. Find its subnet, and set it in `.env`:

```bash
docker network inspect emailengine_emailengine-network \
  --format '{{(index .IPAM.Config 0).Subnet}}'
```

```bash
EENGINE_API_PROXY_ADDRESSES=172.18.0.0/16
```

Apply both with `docker compose up -d`.

## Restrict Access

EmailEngine has an [allowlist for the admin interface](/docs/deployment/security#admin-interface-access-control) of its own. The same page shows how to enforce it in Caddy as well.

To let only your application server use the API, and only your Prometheus server read the metrics:

```text
emailengine.example.com {
    @blocked_api {
        path /v1/*
        not remote_ip 203.0.113.10
    }
    respond @blocked_api 403

    @blocked_metrics {
        path /metrics
        not remote_ip 10.0.0.5
    }
    respond @blocked_metrics 403

    reverse_proxy 127.0.0.1:3000
}
```

If you restrict everything, keep the [paths that others have to reach](/docs/deployment/nginx-proxy#the-api-and-metrics) open.

## Troubleshooting

| Symptom | Cause |
|---------|-------|
| The browser reports a certificate error | Caddy has no certificate yet. `sudo journalctl -u caddy` shows why; usually the hostname does not point to the server, or port 80 or 443 is closed |
| `502` | EmailEngine is not running, or not on `127.0.0.1:3000`. Check with `curl http://127.0.0.1:3000/health` on the server |
| `413` | The message is larger than `max_size`. Raise `EENGINE_MAX_BODY_SIZE` along with it |
| Every request seems to come from the address of Caddy | **Behind reverse proxy** is off under **Configuration** > **General**, or `EENGINE_API_PROXY_ADDRESSES` does not contain the address Caddy connects from |

## See Also

- [Nginx Reverse Proxy](/docs/deployment/nginx-proxy) - The same with Nginx, and what EmailEngine needs from any proxy
- [Cloudflare Tunnel](/docs/deployment/cloudflare-tunnel) - HTTPS without open ports
- [TLS Certificates](/docs/deployment/tls-certificates) - Certificates for the SMTP server and the IMAP proxy
- [Security](/docs/deployment/security) - Access restrictions, security headers, and the checklist
