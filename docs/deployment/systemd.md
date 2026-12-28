---
title: SystemD Service
description: Run EmailEngine as a systemd service on Linux, with the unit file, environment file, hardening and restart policy
sidebar_position: 4
---

# SystemD Service Deployment

Run EmailEngine as a systemd service, so that it starts at boot, restarts after a failure, and logs to the journal. EmailEngine stays in the foreground, writes its log to stdout, and shuts down on `SIGTERM`, so a `Type=simple` unit is all it needs.

Which unit you have depends on how EmailEngine was installed:

| Installation | Unit file | Configuration |
|--------------|-----------|---------------|
| [Automated installer](/docs/installation/linux#method-1-automated-installer-ubuntudebian) | Written by the installer, see [The Installer Layout](#the-installer-layout) | `/etc/emailengine.env` and the unit |
| [Binary](/docs/installation/linux#method-2-binary-installation) | You create it, see [Manual Setup](#manual-setup) | `/etc/emailengine/emailengine.env` |
| [Source](/docs/installation/source#step-5-create-the-systemd-service) | You create it, on the source page | `/opt/emailengine/.env` |

The sections on [service management](#service-management), logs, and resource limits apply to all three.

## The Installer Layout

`install.sh` creates and starts the service. Nothing needs to be added to it:

- The binary is `/opt/emailengine`, owned by root. The service runs it as the system user `emailengine`
- The unit is `/etc/systemd/system/emailengine.service`. It sets the port, the worker count, the log level, and the trusted proxy addresses as `Environment=` lines
- `EENGINE_REDIS` and `EENGINE_SECRET` are in `/etc/emailengine.env`, readable by root only. Installers before v2.84.2 put them in the unit, which every local user can read. Upgrading does not move them; to do it yourself, create the file as in [step 3](#3-write-the-environment-file) below with the existing values, and replace the two lines in the unit with `EnvironmentFile=/etc/emailengine.env`

To add a variable, edit `/etc/emailengine.env` or run `sudo systemctl edit emailengine` and add an `Environment=` line under `[Service]`. Then restart the service. Upgrades keep both files.

## Manual Setup

You need Redis running on the host or reachable from it, and the EmailEngine binary at `/usr/local/bin/emailengine`, where [Binary Installation](/docs/installation/linux#method-2-binary-installation) puts it.

### 1. Check the Binary

```bash
/usr/local/bin/emailengine --version
```

### 2. Create the Service User

```bash
sudo useradd --system --home /var/lib/emailengine --create-home \
  --shell /usr/sbin/nologin emailengine
```

### 3. Write the Environment File

Keep the secrets in a file that only root can read, not in the unit file, which every local user can read. systemd opens the file as root before it switches to the service user, so `emailengine` needs no access to it.

```bash
sudo mkdir -p /etc/emailengine
sudo tee /etc/emailengine/emailengine.env > /dev/null <<EOF
EENGINE_REDIS=redis://127.0.0.1:6379/8
EENGINE_SECRET=$(openssl rand -hex 32)
EENGINE_WORKERS=4
EENGINE_LOG_LEVEL=info
EOF
sudo chmod 600 /etc/emailengine/emailengine.env
```

:::danger[Keep EENGINE_SECRET]
`EENGINE_SECRET` encrypts the account credentials stored in Redis. Without it they cannot be decrypted, so keep a copy outside the server. See [Secret Encryption](/docs/deployment/encryption).
:::

Behind a reverse proxy on the same host, also add the lines that tell EmailEngine to trust its `X-Forwarded-For` header:

```bash
EENGINE_API_PROXY=true
EENGINE_API_PROXY_ADDRESSES=127.0.0.1,::1
```

EmailEngine listens on `127.0.0.1:3000` unless `EENGINE_HOST` and `EENGINE_PORT` say otherwise. [Environment Variables](/docs/configuration/environment-variables) lists everything that can go in the file.

### 4. Create the Unit File

Create `/etc/systemd/system/emailengine.service`:

```ini
[Unit]
Description=EmailEngine
Documentation=https://learn.emailengine.app/
# On Debian and Ubuntu the Redis unit is redis-server.service,
# on most other distributions it is redis.service or valkey.service
After=network-online.target redis-server.service
Wants=network-online.target
# Give up after five failed starts within five minutes
StartLimitIntervalSec=300
StartLimitBurst=5

[Service]
Type=simple
User=emailengine
Group=emailengine
WorkingDirectory=/var/lib/emailengine
EnvironmentFile=/etc/emailengine/emailengine.env
ExecStart=/usr/local/bin/emailengine

Restart=always
RestartSec=5
SyslogIdentifier=emailengine

# Limits, as in the example unit of the EmailEngine repository
LimitNOFILE=500000
LimitNPROC=500000

# Hardening
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=true
ReadWritePaths=/var/lib/emailengine
ProtectKernelTunables=true
ProtectKernelModules=true
ProtectControlGroups=true
ProtectProc=invisible
RestrictSUIDSGID=true
RestrictRealtime=true
LockPersonality=true

[Install]
WantedBy=multi-user.target
```

Before you change the hardening settings:

- **`ProtectSystem=strict`** makes the file system read-only for the service, except for the temporary directory and `ReadWritePaths`. If you move [exports](/docs/receiving/exporting) with `EENGINE_EXPORT_PATH`, add that directory to `ReadWritePaths`
- **The home directory of the service user** should be writable. The binary unpacks files into `~/.cache` when it starts (since v2.87.0). Versions up to v2.99.1 exit with `EROFS` or `ENOTDIR` if they cannot; later ones use the temporary directory
- **`MemoryDenyWriteExecute=true`** is left out on purpose. Node.js compiles code to memory while it runs, and cannot start with it

### 5. Enable and Start

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now emailengine
```

### 6. Verify

```bash
sudo systemctl status emailengine
curl http://127.0.0.1:3000/health
```

A healthy instance answers `{"success":true}`. A `503` carries a `code` that names the failed check; see [Health Check Endpoint](/docs/deployment#health-check-endpoint).

Continue with [Set Up HTTPS](/docs/installation/linux#set-up-https) and [After Installation](/docs/installation#after-installation).

## Service Management

```bash
sudo systemctl stop emailengine
sudo systemctl start emailengine
sudo systemctl restart emailengine
sudo systemctl status emailengine

# How often systemd has restarted it
sudo systemctl show emailengine -p NRestarts
```

EmailEngine reads its environment only at startup, so restart it after changing the environment file. After changing the unit, run `sudo systemctl daemon-reload` first.

On `stop`, EmailEngine waits up to 8 seconds for deliveries in flight to finish, and then exits. That is well within the 90 seconds systemd allows by default, so the unit needs no `TimeoutStopSec`.

### Upgrade

For the binary, see [Upgrade the Binary](/docs/installation/linux#upgrade-the-binary). With the installer layout, run `sudo /opt/upgrade-emailengine.sh`.

### Backup

The data is in Redis, and the secret that decrypts it is in the environment file. Back up both, and store them apart from each other. [Redis Configuration](/docs/configuration/redis#backups) has a script for the Redis part.

## Logs

EmailEngine writes one JSON object per line to stdout, and the journal stores them:

```bash
# Follow
sudo journalctl -u emailengine -f

# A time range
sudo journalctl -u emailengine --since "1 hour ago"

# Raw lines, for jq. This one shows errors
sudo journalctl -u emailengine -o cat | jq -c 'select(.level >= 50)'
```

`journalctl -p err` does not find EmailEngine's errors: the journal stores every line with the same priority, and the severity is the `level` in the JSON. `EENGINE_LOG_LEVEL` sets the verbosity. The default is `trace`, which logs every IMAP command. [Logging](/docs/advanced/logging) describes the levels and the fields.

To bound what the journal keeps, set for example `SystemMaxUse=1G` and `MaxRetentionSec=7day` in `/etc/systemd/journald.conf`, and restart `systemd-journald`.

### Log to a File

For a log collector that cannot read the journal, let systemd append the output to a file:

```ini
[Service]
StandardOutput=append:/var/log/emailengine/emailengine.log
StandardError=inherit
```

Create the directory first. systemd opens the file as root, so neither the service user nor `ReadWritePaths` needs access to it. Rotate it with `logrotate` and `copytruncate`, because EmailEngine keeps the file open.

## Resource Limits

### Restart on Memory Threshold

`MemoryMax` makes the kernel kill the service when it exceeds the limit, and `Restart=always` brings it back:

```ini
[Service]
MemoryMax=4G
```

```text
emailengine.service: A process of this unit has been killed by the OOM killer.
emailengine.service: Main process exited, code=killed, status=9/KILL
emailengine.service: Scheduled restart job, restart counter is at 1.
Started emailengine.service - EmailEngine.
```

Memory use grows with the number of accounts. Watch it for a while with `systemctl status emailengine` before you choose the limit, and leave room for Redis and the operating system. If the service keeps dying at once, `StartLimitBurst` in the unit stops the restarts; run `sudo systemctl reset-failed emailengine` after fixing the cause.

### CPU

`CPUQuota=200%` caps the service at the CPU time of two cores. Account work is spread over `EENGINE_WORKERS` threads, so a quota below the worker count leaves threads waiting.

## Multiple Instances on One Host

Each instance needs its own Redis database and its own port. Two instances on the same database corrupt each other's state.

Create `/etc/systemd/system/emailengine@.service` as a copy of the unit above, with these lines changed:

```ini
[Service]
EnvironmentFile=/etc/emailengine/%i.env
WorkingDirectory=/var/lib/emailengine/%i
ReadWritePaths=/var/lib/emailengine/%i
Environment=HOME=/var/lib/emailengine/%i
SyslogIdentifier=emailengine-%i
```

`HOME` points each instance at the one directory it can write to. Without it, the binary of v2.87.0 to v2.99.1 cannot unpack its files and does not start.

Give each instance an environment file with a database, a port, and a secret of its own:

```bash
for i in 1 2; do
  sudo mkdir -p /var/lib/emailengine/tenant-$i
  sudo chown emailengine:emailengine /var/lib/emailengine/tenant-$i

  printf 'EENGINE_REDIS=redis://127.0.0.1:6379/%s\nEENGINE_PORT=%s\nEENGINE_SECRET=%s\n' \
    "$((8 + i))" "$((3000 + i))" "$(openssl rand -hex 32)" |
    sudo install -m 600 /dev/stdin /etc/emailengine/tenant-$i.env
done

sudo systemctl daemon-reload
sudo systemctl enable --now emailengine@tenant-1 emailengine@tenant-2
```

## Configuration File Instead of Environment Variables

EmailEngine can also read a TOML, JSON or JavaScript file. Name it in the environment file or in the unit:

```bash
NODE_CONFIG_PATH=/etc/emailengine/emailengine.toml
```

```toml
[dbs]
redis = "redis://127.0.0.1:6379/8"

[service]
secret = "your-generated-secret"

[workers]
imap = 4

[log]
level = "info"
```

EmailEngine opens this file itself, so the service user needs to read it:

```bash
sudo chown root:emailengine /etc/emailengine/emailengine.toml
sudo chmod 640 /etc/emailengine/emailengine.toml
```

When a value is set in both places, the environment variable wins. [Configuration Files](/docs/configuration/cli#configuration-files) lists the keys.

## See Also

- [Linux Installation](/docs/installation/linux) - Installing the binary, or letting the installer do all of this
- [Source Installation](/docs/installation/source) - The unit for a source installation
- [Environment Variables](/docs/configuration/environment-variables) - Everything that can go in the environment file
- [Logging](/docs/advanced/logging) - Reading what the service writes to the journal
- [Security](/docs/deployment/security) - What to lock down once the service is running
