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
sudo ./install.sh emailengine.example.com 2.99.0
```

The script finishes when `https://emailengine.example.com` answers, or after waiting 60 seconds for it. It saves the generated Redis password and `EENGINE_SECRET` in `/root/emailengine-credentials.txt`; copy them to a safe place.

Then open `https://emailengine.example.com` and set the admin password, start the trial or register a license, and set the Service URL; see [After Installation](/docs/installation#after-installation). Until a password is set, anyone who opens the address gets the admin interface.

### What It Installs

| Component | Details |
|-----------|---------|
| EmailEngine | `/opt/emailengine`, owned by root and run as the system user `emailengine` |
| Service | `/etc/systemd/system/emailengine.service` |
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

To move to a specific version, run the installer again with that version. While `emailengine.service` is active, it shows the current and the target version, asks for confirmation, and replaces the binary. It keeps the Redis configuration, the unit file, and the secrets.

```bash
sudo ./install.sh emailengine.example.com 2.99.0
```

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
</Tabs>

Set `maxmemory-policy noeviction` in the Redis configuration file (`/etc/redis/redis.conf` on Debian and Ubuntu), keep persistence on, and restart Redis. EmailEngine stores its accounts and queues in Redis, so an eviction policy that drops keys loses them. [Redis Configuration](/docs/configuration/redis#required-redis-configuration) has the settings and the reasons.

### Step 2: Install EmailEngine

```bash
wget https://go.emailengine.app/emailengine.tar.gz
tar xzf emailengine.tar.gz
sudo install -m 755 emailengine /usr/local/bin/emailengine
rm emailengine emailengine.tar.gz

emailengine --version
```

For a specific version, download `https://go.emailengine.app/download/v2.99.0/emailengine.tar.gz` instead. [Verifying a Download](/docs/installation#verifying-a-download) shows how to check the archive.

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

First tell EmailEngine which peer may set `X-Forwarded-For`, by adding these lines to its environment file. Without them, a client that reaches port 3000 directly can claim any source address; see [Trusted Proxy Addresses](/docs/configuration/environment-variables#trusted-proxy-addresses).

```bash
EENGINE_API_PROXY=true
EENGINE_API_PROXY_ADDRESSES=127.0.0.1,::1
```

Then configure the proxy:

<Tabs>
<TabItem value="caddy" label="Caddy" default>

Install Caddy as described in [its documentation](https://caddyserver.com/docs/install), and create `/etc/caddy/Caddyfile`:

```text
emailengine.example.com {
    # Message uploads with attachments
    request_body {
        max_size 100MB
    }

    reverse_proxy localhost:3000 {
        header_up X-Real-IP {remote_host}
    }
}
```

```bash
sudo systemctl reload caddy
```

Caddy obtains the certificate for the hostname and renews it. It sets `X-Forwarded-For` itself, passes the `Host` header through, and forwards event streams without buffering.

</TabItem>
<TabItem value="nginx" label="Nginx">

Follow [Nginx Reverse Proxy](/docs/deployment/nginx-proxy). It has the server block, with the settings the event streams need, and the steps for a Let's Encrypt certificate.

</TabItem>
</Tabs>

Allow only the proxy through the firewall:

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
- [Nginx Reverse Proxy](/docs/deployment/nginx-proxy) - The proxy configuration in full
- [Security](/docs/deployment/security) - Hardening a production deployment
