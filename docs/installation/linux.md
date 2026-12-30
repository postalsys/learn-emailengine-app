---
title: Linux Installation
description: Install EmailEngine on Linux with the automated installer for Ubuntu and Debian or as a standalone binary, and put it behind an HTTPS proxy
sidebar_position: 2
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Installing EmailEngine on Linux

| Method | Choose it when |
|--------|----------------|
| [Automated installer](#method-1-automated-installer-ubuntudebian) | You have a fresh, public Ubuntu or Debian server for EmailEngine alone |
| [Binary](#method-2-binary-installation) | You run an x86_64 server of any distribution and set up Redis, systemd, and the proxy yourself |
| [Source](/docs/installation/source) | You want the lower memory use of a source installation, run on ARM, or need [FIPS mode](/docs/deployment/fips-mode) |

The [system requirements](/docs/installation#system-requirements) are the same for all three. EmailEngine itself runs as an unprivileged user; root is needed only to install it.

## Method 1: Automated Installer (Ubuntu/Debian)

A script that sets up everything a single-server deployment needs. It does not check the distribution; it relies on `apt-get`, systemd, a `redis-server` package that reads `/etc/redis/redis.conf`, and Caddy's Debian package repository.

A new installation needs:

- **Ubuntu 24.04 or Debian 12, or newer.** Ubuntu 22.04 packages Redis 6.0, which is older than the 6.2 EmailEngine asks for
- **A server without other sites on it.** The script overwrites `/etc/caddy/Caddyfile` and appends to `/etc/redis/redis.conf`
- **Ports 80 and 443 reachable from the internet**, because Caddy obtains the TLS certificate during the run
- **A hostname that points to the server.** Without one, the script can request an auto-generated hostname

### Run the Installer

```bash
wget https://go.emailengine.app -O install.sh
chmod +x install.sh
sudo ./install.sh emailengine.example.com
```

Replace `emailengine.example.com` with the hostname EmailEngine will be served on. If you leave it out, the script asks for it, and an empty answer makes it request a hostname from `api.nodemailer.com`.

To install a specific version, add it as the second argument, with or without the leading `v`:

```bash
sudo ./install.sh emailengine.example.com 2.100.1
```

The script finishes when `https://emailengine.example.com` answers, or after waiting 60 seconds for it. It sets a random admin password before the first start and prints it. The password is also saved in `/root/emailengine-credentials.txt`, together with the generated Redis password and `EENGINE_SECRET`; copy them to a safe place.

Then sign in at `https://emailengine.example.com/admin` as `admin`, start the trial or register a license, and set the Service URL; see [After Installation](/docs/installation#after-installation).

Copies of the script downloaded before 31 December 2026 do not set a password. After an installation with one of them, anyone who opens the address gets the admin interface until you [set a password](/docs/configuration/reset-password).

### What It Installs

| Component | Details |
|-----------|---------|
| EmailEngine | `/opt/emailengine`, owned by root and run as the system user `emailengine` |
| Service | `/etc/systemd/system/emailengine.service`. The home directory of the service user is `/var/lib/emailengine` |
| Secrets | `EENGINE_REDIS` (database 8, with the password) and `EENGINE_SECRET` in `/etc/emailengine.env`, readable by root only. Installers before v2.84.2 wrote them into the unit file, which every local user can read |
| Redis | The distribution's package, with a generated password, `maxmemory-policy noeviction`, and RDB snapshots |
| Caddy | HTTPS for the hostname, a redirect from port 80, and a 100 MB request body limit |
| Upgrade script | `/opt/upgrade-emailengine.sh` |

The unit sets `EENGINE_PORT=3000`, `EENGINE_WORKERS=8`, `EENGINE_LOG_LEVEL=info`, `EENGINE_API_PROXY=true`, and `EENGINE_API_PROXY_ADDRESSES=127.0.0.1,::1`, so that only Caddy on the same host may set `X-Forwarded-For`. It also sets `EENGINE_INSTALL_SCRIPT=true`, which makes the **Upgrade instructions** page of the admin interface describe this layout. To change the configuration, see [The Installer Layout](/docs/deployment/systemd#the-installer-layout).

### Upgrade

```bash
sudo /opt/upgrade-emailengine.sh
```

The script downloads the latest release, compares its version with the installed one, and replaces the binary and restarts the service if they differ.

To move to a specific version, or to repair an installation that does not start, download the installer again and run it with that version. It recognizes an existing installation, running or stopped, shows the current and the target version, asks for confirmation, and replaces the binary. It keeps the Redis configuration, the unit file, and the secrets.

```bash
wget https://go.emailengine.app -O install.sh
sudo bash install.sh emailengine.example.com 2.100.1
```

:::danger[Do not reuse an old copy of install.sh]
Copies downloaded before January 2027 recognize an existing installation only while the service is running. If it is stopped or has crashed, they generate a new `EENGINE_SECRET` and overwrite `/etc/emailengine.env` and `/root/emailengine-credentials.txt`. The stored account credentials can then only be decrypted with a copy of the old secret.
:::

:::note[The service exits with ENOTDIR]
Those copies also made the binary itself the home directory of the service user. EmailEngine v2.87.0 to v2.99.1 unpack files into the home directory, and exit at startup with `ENOTDIR: not a directory, mkdir '/opt/emailengine/.cache/pkg'`. Later versions use the temporary directory if they cannot write there. To repair a server that runs one of the affected versions, upgrade it, run the current installer, or move the home directory:

```bash
sudo systemctl stop emailengine
sudo install -d -o emailengine -g emailengine -m 700 /var/lib/emailengine
sudo usermod -d /var/lib/emailengine emailengine
sudo systemctl start emailengine
```
:::

## Method 2: Binary Installation

The archive contains one file, an x86_64 executable with its own Node.js 24. The systemd unit on [SystemD Service](/docs/deployment/systemd) expects it at `/usr/local/bin/emailengine`, which is where these steps put it. The automated installer uses `/opt/emailengine` instead, and its upgrade script knows only that path, so do not mix the two layouts.

### Step 1: Install Redis

<Tabs>
<TabItem value="debian" label="Ubuntu / Debian" default>

```bash
sudo apt update
sudo apt install redis-server
sudo systemctl enable --now redis-server
```

</TabItem>
<TabItem value="rhel" label="RHEL 9 and derivatives">

```bash
sudo dnf install redis
sudo systemctl enable --now redis
```

</TabItem>
<TabItem value="rhel10" label="RHEL 10 and derivatives">

RHEL 10 packages Valkey, a fork of Redis that EmailEngine works with, instead of Redis:

```bash
sudo dnf install valkey
sudo systemctl enable --now valkey
```

</TabItem>
</Tabs>

Set `maxmemory-policy noeviction` in the Redis configuration file (`/etc/redis/redis.conf` on Debian, Ubuntu and RHEL 9, `/etc/valkey/valkey.conf` on RHEL 10), keep persistence on, and restart Redis. Ubuntu 22.04 packages Redis 6.0, which is too old; use a newer Ubuntu, or the [packages of the Redis project](https://redis.io/docs/latest/operate/oss_and_stack/install/archive/install-redis/install-redis-on-linux/). EmailEngine stores its accounts and queues in Redis, so an eviction policy that drops keys loses them. [Redis Configuration](/docs/configuration/redis#required-redis-configuration) has the settings and the reasons.

### Step 2: Install EmailEngine

```bash
wget https://go.emailengine.app/emailengine.tar.gz
tar xzf emailengine.tar.gz
sudo install -m 755 emailengine /usr/local/bin/emailengine
rm emailengine emailengine.tar.gz

emailengine --version
```

For a specific version, download `https://go.emailengine.app/download/v2.100.1/emailengine.tar.gz` instead. [Verifying a Download](/docs/installation#verifying-a-download) shows how to check the archive.

### Step 3: Start It Once

```bash
emailengine --dbs.redis="redis://127.0.0.1:6379/8"
```

In another terminal:

```bash
curl http://localhost:3000/health
# {"success":true}
```

Stop it with `Ctrl+C`. Do not connect accounts yet: this run has no `EENGINE_SECRET`, so credentials would be stored unencrypted.

### Step 4: Run It as a Service

[SystemD Service](/docs/deployment/systemd#manual-setup) continues from here: it creates the service user, the environment file with `EENGINE_REDIS` and `EENGINE_SECRET`, and the unit.

### Upgrade the Binary

```bash
wget https://go.emailengine.app/emailengine.tar.gz
tar xzf emailengine.tar.gz
sudo install -m 755 emailengine /usr/local/bin/emailengine
sudo systemctl restart emailengine

emailengine --version
```

## Set Up HTTPS

The installer has already configured Caddy. For the other methods, put a reverse proxy in front of EmailEngine. EmailEngine listens on `127.0.0.1:3000` by default, so only the proxy on the same host reaches it.

| Proxy | Choose it when |
|-------|----------------|
| [Caddy](/docs/deployment/caddy) | You start from nothing. It gets and renews the certificate on its own |
| [Nginx](/docs/deployment/nginx-proxy) | You already run Nginx on the server |
| [Cloudflare Tunnel](/docs/deployment/cloudflare-tunnel) | The server must have no open inbound ports, or has no public address |

Each page also has the settings that tell EmailEngine to trust the `X-Forwarded-For` header of that proxy, and of nobody else.

With Caddy or Nginx, allow only the proxy through the firewall. A tunnel needs neither port 80 nor 443:

```bash
sudo ufw allow OpenSSH
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw enable
```

Finally set the **Service URL** under **Configuration** > **General** to the public `https://` address.

## Performance Tuning

- [Redis Configuration](/docs/configuration/redis) - memory policy, persistence, connection limits, and keepalive settings
- [Performance Tuning](/docs/advanced/performance-tuning) - `EENGINE_WORKERS` and the other worker counts, sub-connections, and memory

## See Also

- [After Installation](/docs/installation#after-installation) - Password, license, Service URL, and the first account
- [SystemD Service](/docs/deployment/systemd) - The unit file, hardening, logs, and resource limits
- [Source Installation](/docs/installation/source) - Running on the host's own Node.js instead of the binary
- [Choosing a Host](/docs/deployment/hosting) - Providers that block the ports EmailEngine sends through
- [Security](/docs/deployment/security) - Hardening a production deployment
