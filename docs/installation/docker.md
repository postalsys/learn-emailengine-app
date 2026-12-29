---
title: Docker Installation
description: Run EmailEngine and Redis in Docker with the official Compose file or with docker run, and choose an image tag to pin
sidebar_position: 5
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Running EmailEngine in Docker

EmailEngine is published as a container image for `linux/amd64` and `linux/arm64`. The official Compose file runs it together with Redis and is the shortest way to a working instance.

## Docker Compose (Recommended)

<Tabs>
<TabItem value="official" label="Official Compose file" default>

Download the file, generate the encryption secret, and start both containers:

```bash
mkdir emailengine && cd emailengine
curl -LO https://go.emailengine.app/docker-compose.yml

echo "EENGINE_SECRET=$(openssl rand -hex 32)" > .env
docker compose up -d
```

Keep a copy of `EENGINE_SECRET`: the credentials EmailEngine stores can only be decrypted with it. Compose refuses to start without the variable (since v2.79.8; earlier files fell back to a published default secret).

The URL serves the `docker-compose.yml` on the master branch of the EmailEngine repository. It defines two services:

- **`emailengine`**, from `postalsys/emailengine:latest`. The API and admin interface (port 3000), the SMTP server (2525), and the IMAP proxy (9993) are published on `127.0.0.1` only
- **`redis`**, from `redis:7-alpine`, with `maxmemory-policy noeviction`, no memory limit, snapshots to disk, and the named volume `redis-data`. Its port is not published

The header of the file asks for at least 8 GB of memory and 4 cores in production, because Redis shares the host with EmailEngine.

</TabItem>
<TabItem value="custom" label="Your own Compose file">

A minimal file to start from. Put the output of `openssl rand -hex 32` in a `.env` file next to it, as `EENGINE_SECRET=...`:

```yaml
services:
  redis:
    image: redis:7-alpine
    command: redis-server --maxmemory-policy noeviction --save 900 1 --save 300 10 --save 60 10000
    volumes:
      - redis-data:/data
    restart: unless-stopped
    healthcheck:
      test: ["CMD", "redis-cli", "ping"]
      interval: 10s

  emailengine:
    image: postalsys/emailengine:v2
    ports:
      - "127.0.0.1:3000:3000"
    environment:
      - EENGINE_REDIS=redis://redis:6379/8
      - EENGINE_SECRET=${EENGINE_SECRET:?set EENGINE_SECRET in .env}
      - EENGINE_LOG_LEVEL=info
    depends_on:
      redis:
        condition: service_healthy
    restart: unless-stopped

volumes:
  redis-data:
```

```bash
docker compose up -d
```

</TabItem>
</Tabs>

Check that it runs:

```bash
curl http://localhost:3000/health
# {"success":true}
```

Open `http://localhost:3000` and continue with [After Installation](/docs/installation#after-installation).

## Configuring the Official Compose File

The file takes its values from `.env`. Every variable except `EENGINE_SECRET` has a default:

| Variable | Default | Description |
|----------|---------|-------------|
| `EENGINE_SECRET` | none, required | Encryption secret for stored credentials |
| `EMAILENGINE_VERSION` | `latest` | [Image tag](#image-tags) to run |
| `EENGINE_REDIS` | `redis://redis:6379/2` | Redis connection URL |
| `REDIS_PASSWORD` | none | Password the Redis container asks for. `EENGINE_REDIS` has to carry the same password |
| `EENGINE_WORKERS` | `4` | Account worker threads |
| `EENGINE_LOG_LEVEL` | `info` | [Log level](/docs/advanced/logging#setting-the-log-level) |
| `EENGINE_API_PROXY_ADDRESSES` | none | Addresses of the reverse proxies allowed to set `X-Forwarded-For` |
| `EENGINE_SETTINGS` | none | JSON object of [settings](/docs/configuration/prepared-settings) applied on every start |
| `EMAILENGINE_API_BIND`, `EMAILENGINE_API_PORT` | `127.0.0.1`, `3000` | Host address and port of the API and admin interface |
| `EMAILENGINE_SMTP_BIND`, `EMAILENGINE_SMTP_PORT` | `127.0.0.1`, `2525` | Host address and port of the SMTP server |
| `EMAILENGINE_IMAP_BIND`, `EMAILENGINE_IMAP_PORT` | `127.0.0.1`, `9993` | Host address and port of the IMAP proxy |
| `REDIS_VERSION` | `7-alpine` | Tag of the Redis image |
| `RESTART_POLICY` | `unless-stopped` | Restart policy of both containers |

A `.env` for production, with a Redis password and a fixed release:

```bash
# Generate each value with: openssl rand -hex 32
EENGINE_SECRET=your-generated-secret
REDIS_PASSWORD=your-redis-password
EENGINE_REDIS=redis://:your-redis-password@redis:6379/2

EMAILENGINE_VERSION=v2.100.1
EENGINE_WORKERS=8

# The proxy in front of EmailEngine, here the gateway of the Compose network
EENGINE_API_PROXY_ADDRESSES=172.18.0.1
```

Use hexadecimal or alphanumeric characters for the Redis password, because it becomes part of a URL. The EmailEngine repository has a script, `setup-production.sh`, that generates the secrets and writes such a file.

### Other Environment Variables

The container gets only the `EENGINE_*` variables from the table above. Any other [environment variable](/docs/configuration/environment-variables) in `.env` is ignored until you pass it on in a `docker-compose.override.yml`, which Compose merges into the official file:

```yaml
services:
  emailengine:
    environment:
      EENGINE_MAX_SIZE: 25M
      EENGINE_ADMIN_ACCESS_ADDRESSES: 203.0.113.0/24
```

### SMTP Server and IMAP Proxy

The ports are published, but both servers are off until you enable them under **Configuration** > **SMTP server** and **Configuration** > **IMAP proxy**. Set **Listen address** to `0.0.0.0` there: a server that listens on `127.0.0.1` inside the container cannot be reached through the published port. The same for the SMTP server in `EENGINE_SETTINGS`, on one line:

```bash
EENGINE_SETTINGS={"smtpServerEnabled":true,"smtpServerPort":2525,"smtpServerHost":"0.0.0.0","smtpServerAuthEnabled":true,"smtpServerPassword":"change-me"}
```

## Docker Run

To use a Redis that already exists, run the image alone:

```bash
docker run -d \
  --name emailengine \
  --restart unless-stopped \
  -p 127.0.0.1:3000:3000 \
  -e EENGINE_REDIS="redis://redis-host:6379/8" \
  -e EENGINE_SECRET="your-secret-key-at-least-32-chars" \
  -e EENGINE_LOG_LEVEL=info \
  postalsys/emailengine:v2
```

For a Redis on the Docker host itself, use `host.docker.internal` as the host name. On Linux that also needs `--add-host=host.docker.internal:host-gateway`, and Redis has to accept connections from the Docker network.

## Reverse Proxy

Put a proxy with HTTPS in front of the container, and leave port 3000 on `127.0.0.1`. Docker writes its own firewall rules, so a port published on all interfaces is open to the network even when `ufw` denies it.

The image sets `EENGINE_API_PROXY=true`, which makes EmailEngine read client addresses from `X-Forwarded-For`. Name the proxy in `EENGINE_API_PROXY_ADDRESSES`, otherwise any client that reaches the port can claim any address; see [Trusted Proxy Addresses](/docs/configuration/environment-variables#trusted-proxy-addresses). The address depends on where the proxy runs:

- **On the Docker host:** the gateway of the container network. `docker network inspect emailengine_emailengine-network` shows it for the official file
- **In a container on the same network:** the address of that container, or the subnet of the network

The server block is on [Nginx Reverse Proxy](/docs/deployment/nginx-proxy). For an Nginx in the same Compose project, use the service name as the upstream: `proxy_pass http://emailengine:3000;`.

## Image Tags

Every release publishes the first four tags. The master branch publishes `edge`.

| Tag | Points at | Use it when |
|-----|-----------|-------------|
| `v2.100.1` | One release | The version changes only when you change it. Recommended for production |
| `v2.99` | The newest patch of that minor version | You want patch releases without minor upgrades |
| `v2` | The newest v2 release | You want every release |
| `latest` | The newest release, today the same as `v2` | Evaluation. It will move to the next major version |
| `edge` | The latest commit on master | You want to test unreleased changes. Not for production |

Docker Hub (`postalsys/emailengine`) and the GitHub Container Registry (`ghcr.io/postalsys/emailengine`) carry the same tags.

## What the Image Contains

- **Node.js 24** on Alpine Linux (since v2.79.9; earlier images ran Node.js 22), pinned by digest, so each release fixes the Node.js version inside it. A Node.js security fix arrives with a new release; see [Node.js Runtime](/docs/deployment/security#nodejs-runtime)
- **No npm and no Redis.** The application files belong to root, and EmailEngine runs as an unprivileged user (UID 101) under `dumb-init`
- **Container defaults:** `EENGINE_HOST=0.0.0.0`, `EENGINE_API_PROXY=true`, and `NODE_OPTIONS=--max-semi-space-size=16`. A `NODE_OPTIONS` of your own replaces the last one; see [Node.js Heap](/docs/advanced/performance-tuning#nodejs-heap)
- **A health check** that requests `/health/live` every 30 seconds, so the container turns unhealthy when the process stops answering HTTP, not when Redis is away. It follows the port, bind address, and TLS setting of the API since v2.87.1. The official Compose file replaces it with a check of `/health`, which also covers the workers and Redis

## Operating the Containers

### Logs and Commands

```bash
docker compose ps
docker compose logs -f emailengine

# The EmailEngine CLI
docker compose exec emailengine node bin/emailengine.js --help

# Memory and CPU use
docker stats
```

For a container started with `docker run`, use `docker logs -f emailengine` and `docker exec emailengine node bin/emailengine.js --help`. The [CLI reference](/docs/configuration/cli) lists the commands.

### Upgrade

With Compose, set `EMAILENGINE_VERSION` in `.env` to the new version if you pin it, then:

```bash
docker compose pull emailengine
docker compose up -d emailengine
```

With `docker run`, pull the new image, remove the container, and start it again with the same options. The data is in Redis, so nothing is lost with the container:

```bash
docker pull postalsys/emailengine:v2
docker stop emailengine
docker rm emailengine
```

### Backup

All data is in Redis, and the credentials in it are encrypted with `EENGINE_SECRET`. Back up both. With `REDIS_PASSWORD` set, add `-a` and the password to the `redis-cli` command:

```bash
docker compose exec redis redis-cli SAVE
docker compose cp redis:/data/dump.rdb ./emailengine-$(date +%Y%m%d).rdb
```

To restore, stop both containers first, so that Redis does not overwrite the file:

```bash
docker compose stop
docker compose cp ./emailengine-20261228.rdb redis:/data/dump.rdb
docker compose start
```

`docker compose down` removes the containers and keeps the data. `docker compose down -v` deletes the `redis-data` volume, and with it every account.

## See Also

- [After Installation](/docs/installation#after-installation) - Password, license, Service URL, and the first account
- [Kubernetes](/docs/deployment/kubernetes) - Running the same image in a cluster
- [Redis Configuration](/docs/configuration/redis) - Persistence, memory policy, and connection URLs
- [Environment Variables](/docs/configuration/environment-variables) - Everything configurable at startup
- [Security](/docs/deployment/security) - Hardening a production deployment
