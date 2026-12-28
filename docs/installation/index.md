---
title: Installing EmailEngine
sidebar_label: Overview
description: Install EmailEngine on Linux, macOS, Windows, or Docker, start it for evaluation, and complete the first steps after installation.
sidebar_position: 1
keywords:
  - install EmailEngine
  - EmailEngine Docker
  - EmailEngine setup
  - self-hosted email API installation
  - email gateway setup
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Installing EmailEngine

EmailEngine needs a Redis server and one of its builds: a container image, a standalone executable, or the source code on Node.js. Pick the build for your platform, start it, then follow [After Installation](#after-installation).

## Choose an Installation Method

| Platform | Method | Use it for |
|----------|--------|------------|
| Any, x86_64 or ARM64 | [Docker](/docs/installation/docker) | Containers. The Compose file brings Redis with it |
| Ubuntu or Debian server | [Automated installer](/docs/installation/linux#method-1-automated-installer-ubuntudebian) | A fresh public server: installs EmailEngine, Redis, and Caddy with HTTPS in one run |
| Linux x86_64 | [Binary](/docs/installation/linux#method-2-binary-installation) | A server with a Redis and a reverse proxy of your own |
| macOS, Apple Silicon | [PKG installer](/docs/installation/macos) | Development on a Mac |
| Windows x64 | [Executable or WSL2](/docs/installation/windows) | Development and evaluation on Windows |
| Any platform with Node.js | [Source](/docs/installation/source) or npm | Production servers with limited memory, [FIPS mode](/docs/deployment/fips-mode), and platforms without a binary |

There is no Linux binary for ARM and, since v2.99.0, no macOS build for Intel. Use Docker or source there.

## Quick Start

Each of these starts EmailEngine on `http://localhost:3000` for evaluation. All but the first expect Redis on `127.0.0.1:6379` and use its database 8.

<Tabs>
<TabItem value="compose" label="Docker Compose" default>

```bash
mkdir emailengine && cd emailengine
curl -LO https://go.emailengine.app/docker-compose.yml
echo "EENGINE_SECRET=$(openssl rand -hex 32)" > .env
docker compose up -d
```

</TabItem>
<TabItem value="linux" label="Linux binary">

```bash
wget https://go.emailengine.app/emailengine.tar.gz
tar xzf emailengine.tar.gz
./emailengine --dbs.redis="redis://127.0.0.1:6379/8"
```

</TabItem>
<TabItem value="npm" label="npm">

```bash
# Requires a supported Node.js release, see the source installation page
npm install -g emailengine-app
emailengine --dbs.redis="redis://127.0.0.1:6379/8"
```

</TabItem>
<TabItem value="source" label="Source">

```bash
# The archive has no top-level directory, so make one
mkdir emailengine && cd emailengine
curl -L https://go.emailengine.app/source-dist.tar.gz | tar xz
node server.js --dbs.redis="redis://127.0.0.1:6379/8"
```

</TabItem>
</Tabs>

Set `EENGINE_SECRET` before connecting real accounts. Without it, passwords and tokens are stored in Redis unencrypted; see [Secret Encryption](/docs/deployment/encryption). The Compose commands above already set it. For npm, set it in the environment: since v2.84.2 an npm install does not read a `.env` file from the directory it is started in.

## System Requirements

| | Evaluation | Production |
|---|---|---|
| **CPU** | 1-2 cores | 4 cores or more |
| **Memory** | 2 GB | 4-8 GB, more with the account count |
| **Storage** | 10 GB | 20 GB SSD or more |

- **Redis** 6.2 or newer, or [Valkey](/docs/configuration/redis#redis-version), stand-alone, with `maxmemory-policy noeviction` and persistence enabled. Redis is EmailEngine's database, not a cache; [Redis Configuration](/docs/configuration/redis) has the settings and the [memory to plan per account](/docs/configuration/redis#memory-sizing)
- **Node.js**, only for npm and source installations. The [supported range](/docs/installation/source#required-software) is on the source page; the binaries and the Docker image carry their own

## After Installation

1. **Check that it runs.** The health endpoint answers `{"success":true}` once every worker is up:

   ```bash
   curl http://localhost:3000/health
   ```

2. **Set the admin password.** A new instance opens the admin interface without a login and refuses to issue access tokens until a password is set. Open `http://localhost:3000` and click **Enable authentication** on the warning card, or see [Admin Password](/docs/deployment/admin-authentication#admin-password) for the command line and provisioning alternatives.
3. **Start a trial or register a license.** Without either, accounts stop syncing within minutes of starting, and the API answers `403`. The 14-day trial starts from the dashboard and needs no account; see [Licensing](/docs/licensing).
4. **Set the Service URL** under **Configuration** > **General** to the public address of the instance. OAuth2 redirects, hosted authentication forms, and passkeys are built from it.
5. **Connect an account and receive its events.** [Quick Start](/docs/getting-started/quick-start) walks through a token, the first account, sending, and webhooks. Gmail and Microsoft 365 accounts need an [OAuth2 application](/docs/accounts/oauth2-setup) first.
6. **Lock the instance down** before it faces a network: HTTPS through [Caddy](/docs/deployment/caddy), [Nginx](/docs/deployment/nginx-proxy) or a [Cloudflare Tunnel](/docs/deployment/cloudflare-tunnel), and the [security checklist](/docs/deployment/security#security-checklist).

## Cloud Platforms

[Choosing a Host](/docs/deployment/hosting) compares providers by the outbound mail ports they block and the managed Redis they offer. It also has the one-click deployments for Render, Easypanel, Hostinger, and DigitalOcean.

## Verifying a Download

GitHub Actions builds, signs, and publishes every release. The macOS package is signed and notarized, and the Windows executable carries an Authenticode signature of Postal Systems OÜ; macOS and Windows check those on their own. The Linux binary and the source archive have no signature of their own, so check them against `hashes.txt`, a PGP-signed list of the SHA-256 digests of the release files:

```bash
curl -LO https://go.emailengine.app/emailengine.tar.gz
curl -LO https://go.emailengine.app/hashes.txt

# The two digests must match
sha256sum emailengine.tar.gz
grep emailengine.tar.gz hashes.txt
```

To check the signature of the list as well:

```bash
curl -sL https://github.com/andris9.gpg | gpg --import
gpg --verify hashes.txt
```

A good signature names `Postalsys Releases <releases@postalsys.com>` and the key fingerprint `9777 3593 92D7 9550 B4BF F1AF B6F0 7B59 064F 9CCA`. The warning that the key is not certified only means you have not signed it yourself; compare the fingerprint instead.

The list also names the commit the release was built from and, since v2.87.1, the Node.js version bundled into the binaries (`Binaries bundle Node.js`). The version in the `Built from` line belongs to the build machine. For a pinned version, use `https://go.emailengine.app/download/vX.X.X/hashes.txt`.

## See Also

- [Quick Start](/docs/getting-started/quick-start) - From a running instance to the first message and webhook
- [Configuration](/docs/configuration) - Environment variables, Redis, and prepared settings
- [Choosing a Host](/docs/deployment/hosting) - Providers, blocked mail ports, and one-click deployments
- [Deployment](/docs/deployment) - Reverse proxies, SystemD, Kubernetes, and hardening
- [Troubleshooting](/docs/troubleshooting) - Common install and startup problems
