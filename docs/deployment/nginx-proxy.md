---
title: Nginx Reverse Proxy
description: Put Nginx with HTTPS in front of EmailEngine - the server block, trusted proxy addresses, a Let's Encrypt certificate, and access restrictions
sidebar_position: 7
---

# Nginx Reverse Proxy Setup

EmailEngine serves plain HTTP on `127.0.0.1:3000` by default. This page puts Nginx in front of it for HTTPS on Ubuntu or Debian, in five steps. The examples use the hostname `emailengine.example.com`, which has to point to the server, with ports 80 and 443 open.

## 1. Install Nginx

```bash
sudo apt update
sudo apt install nginx
```

## 2. Create a Temporary Certificate

Nginx does not start an HTTPS listener without a certificate. Create a self-signed one for now; step 5 replaces it:

```bash
sudo openssl req -x509 -newkey rsa:2048 -nodes -days 30 \
  -subj "/CN=emailengine.example.com" \
  -keyout /etc/ssl/private/emailengine-privkey.pem \
  -out /etc/ssl/certs/emailengine-fullchain.pem
sudo chmod 600 /etc/ssl/private/emailengine-privkey.pem
```

## 3. Configure the Site

Create `/etc/nginx/sites-available/emailengine.conf`:

```nginx
server {
    listen 80;
    listen [::]:80;
    server_name emailengine.example.com;

    # Inside a location, so that acme.sh can answer validation requests next to it
    location / {
        return 301 https://$host$request_uri;
    }
}

server {
    listen 443 ssl http2;
    listen [::]:443 ssl http2;
    server_name emailengine.example.com;

    ssl_certificate /etc/ssl/certs/emailengine-fullchain.pem;
    ssl_certificate_key /etc/ssl/private/emailengine-privkey.pem;
    ssl_protocols TLSv1.2 TLSv1.3;

    # The largest request EmailEngine accepts by default (EENGINE_MAX_BODY_SIZE)
    client_max_body_size 50m;

    # Every location below inherits these
    proxy_http_version 1.1;
    proxy_set_header Host $http_host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;

    # Must be longer than the 90 seconds between keep-alives on an event stream
    proxy_read_timeout 300s;

    location / {
        proxy_pass http://127.0.0.1:3000;
    }
}
```

Enable it:

```bash
sudo ln -s /etc/nginx/sites-available/emailengine.conf /etc/nginx/sites-enabled/
sudo nginx -t
sudo systemctl reload nginx
```

Nginx 1.25.1 and newer print a deprecation warning for `listen ... http2`. The line keeps working; on those versions you can write `listen 443 ssl;` and a separate `http2 on;` instead.

### What EmailEngine Needs From the Proxy

- **A read timeout above 90 seconds.** The admin interface, [`GET /v1/changes`](/docs/api/get-v-1-changes) and [`/mcp`](/docs/mcp/protocol) keep responses open to stream events, and send a keep-alive every 90 seconds. The Nginx default of 60 seconds would cut them off. Buffering needs no setting: EmailEngine marks these responses with `X-Accel-Buffering: no`, which Nginx follows
- **Request buffering left on**, as it is by default. EmailEngine gives a request body 10 seconds to arrive (`EENGINE_MAX_PAYLOAD_TIMEOUT`). Nginx collects a slow upload first and then passes it on at once
- **No security headers.** EmailEngine sends its own, including `Strict-Transport-Security` once the Service URL is `https://`. A second `Content-Security-Policy` would be enforced together with the first; see [Security Headers](/docs/deployment/security#security-headers)
- **No WebSocket settings.** EmailEngine does not use WebSockets

## 4. Tell EmailEngine About the Proxy {#tell-emailengine-to-trust-the-proxy}

Without this step, EmailEngine cannot tell a real client address from a forged one. Add the address Nginx connects from to the [environment](/docs/configuration/environment-variables) of EmailEngine, and restart EmailEngine:

```bash
# Nginx on the same host
EENGINE_API_PROXY_ADDRESSES=127.0.0.1,::1
```

From then on, EmailEngine accepts the `X-Forwarded-For` header from these peers only. The list takes IP addresses and CIDR ranges.

If the variable is not set, EmailEngine takes the first address in the header from any peer and logs a warning at startup. A client that reaches port 3000 directly can then claim any address and pass the [admin allowlist](/docs/deployment/security#admin-interface-access-control) or the address restriction of an access token.

The header is read at all only while **Behind reverse proxy** is on, under **Configuration** > **General**. It is on by default, unless the instance was first started with `EENGINE_API_PROXY=false`. After the first start, the stored setting counts and the variable has no effect.

Then set the **Service URL** on the same page to `https://emailengine.example.com`. EmailEngine does not take its public address from the forwarded headers. OAuth2 redirects, hosted authentication forms, and tracking links are built from the Service URL, and an `https://` one also marks the admin session cookie `Secure`.

## 5. Get a Certificate

[acme.sh](https://github.com/acmesh-official/acme.sh) gets a certificate from Let's Encrypt and renews it. Run it as root, so that it can reload Nginx:

```bash
sudo -i
curl https://get.acme.sh | sh -s email=admin@example.com

/root/.acme.sh/acme.sh --issue --nginx --server letsencrypt \
  -d emailengine.example.com \
  --key-file       /etc/ssl/private/emailengine-privkey.pem \
  --fullchain-file /etc/ssl/certs/emailengine-fullchain.pem \
  --reloadcmd      "systemctl reload nginx"
```

It installs a cron job that renews the certificate and reloads Nginx. Check the result:

```bash
curl https://emailengine.example.com/health
# {"success":true}
```

## Certificates for the SMTP Server and the IMAP Proxy

Mail clients connect to the [SMTP server](/docs/sending/smtp-interface) and the [IMAP proxy](/docs/receiving/imap-proxy-server) directly, not through Nginx. With TLS on, those listeners present a certificate that EmailEngine manages; see [TLS Certificates](/docs/deployment/tls-certificates).

To let EmailEngine get one from Let's Encrypt for a hostname such as `smtp.example.com`, forward the validation requests for that name to it:

```nginx
server {
    listen 80;
    listen [::]:80;
    server_name smtp.example.com;

    location /.well-known/acme-challenge/ {
        proxy_set_header Host $host;
        proxy_pass http://127.0.0.1:3000;
    }
}
```

## Restrict Access

### The Admin Interface

EmailEngine has an allowlist of its own for `/admin`, [`EENGINE_ADMIN_ACCESS_ADDRESSES`](/docs/deployment/security#admin-interface-access-control). To stop the request before it reaches EmailEngine, add a location to the server block:

```nginx
location /admin {
    allow 203.0.113.0/24;  # Office network
    allow 198.51.100.42;   # VPN server
    deny all;

    proxy_pass http://127.0.0.1:3000;
}
```

The location inherits the headers from the server block as long as it has no `proxy_set_header` line of its own.

### The API and Metrics

Restrict the API to the servers of your own application, and the [metrics](/docs/advanced/monitoring#prometheus-metrics) to your Prometheus server:

```nginx
location /v1/ {
    allow 203.0.113.10;    # Application server
    deny all;
    proxy_pass http://127.0.0.1:3000;
}

location = /metrics {
    allow 10.0.0.5;        # Prometheus
    deny all;
    proxy_pass http://127.0.0.1:3000;
}
```

If you restrict everything, keep the paths that others have to reach open: `/accounts/new` and the pages below it (hosted authentication forms), `/static/` (their stylesheets and scripts), `/oauth` (provider redirects and Microsoft Graph notifications), `/open.gif` and `/redirect` (tracking), and `/unsubscribe`.

:::note[No basic authentication on the API]
Do not use `auth_basic` for `/v1/`, `/mcp` or `/metrics`. Their clients send an access token in the same `Authorization` header.
:::

## Limit the Request Rate

To slow down a client that sends too many requests, define a zone at the top of the file, outside the server blocks, and use it in the location:

```nginx
limit_req_zone $binary_remote_addr zone=emailengine:10m rate=10r/s;
```

```nginx
location / {
    limit_req zone=emailengine burst=20 nodelay;
    proxy_pass http://127.0.0.1:3000;
}
```

The limit counts per client address. Your own application usually sends all its API calls from one address, so leave `/v1/` in a location without the limit, or set the rate above what the application needs. To limit a single access token instead, use a [per-token rate limit](/docs/deployment/security#per-token-rate-limiting).

## Switch to a Standby Instance

If you keep a [standby host](/docs/deployment#failover) for EmailEngine, an upstream with a backup server moves the traffic to it once it is started:

```nginx
upstream emailengine {
    server 10.0.1.10:3000 max_fails=3 fail_timeout=30s;
    server 10.0.1.11:3000 backup;
}
```

Use `proxy_pass http://emailengine;` in the locations. Keep EmailEngine on the standby host stopped until the primary is down: Nginx only routes requests, and two running instances on one Redis database corrupt each other's state.

## Troubleshooting

| Symptom | Cause |
|---------|-------|
| `502 Bad Gateway` | EmailEngine is not running, or not on `127.0.0.1:3000`. Check with `curl http://127.0.0.1:3000/health` on the server |
| `413 Request Entity Too Large` | The message is larger than `client_max_body_size`. Raise `EENGINE_MAX_BODY_SIZE` along with it |
| `504 Gateway Time-out` on slow API calls | The call takes longer than `proxy_read_timeout` |
| The admin interface stops updating until the page is reloaded | `proxy_read_timeout` is 90 seconds or less |
| Every request seems to come from `127.0.0.1` | **Behind reverse proxy** is off, or `EENGINE_API_PROXY_ADDRESSES` does not contain the address Nginx connects from |

## See Also

- [Security](/docs/deployment/security) - Access restrictions, security headers, and the checklist
- [TLS Certificates](/docs/deployment/tls-certificates) - Certificates for the listeners EmailEngine runs itself
- [Caddy](/docs/deployment/caddy) - A proxy that gets the certificate on its own
- [Cloudflare Tunnel](/docs/deployment/cloudflare-tunnel) - HTTPS without open inbound ports
- [Trusted Proxy Addresses](/docs/configuration/environment-variables#trusted-proxy-addresses) - The reference for the forwarded header settings
- [MCP Protocol](/docs/mcp/protocol) - What the MCP endpoint needs from a proxy
