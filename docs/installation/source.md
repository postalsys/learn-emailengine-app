---
title: Source Installation
description: Run EmailEngine from the source archive or npm on your own Node.js, under systemd, launchd or PM2
sidebar_position: 6
---

# Installing EmailEngine from Source

Run EmailEngine on the Node.js of the host. The release archive carries the application with all its dependencies, so there is nothing to build.

Compared with the binaries, a source installation:

- **Uses less memory.** A binary keeps the application files in a compressed snapshot inside the executable and serves them from memory. From source, they stay on disk
- **Lets you choose the Node.js release and its options**, `NODE_OPTIONS` included. In return, Node.js security fixes are yours to install; see [Node.js Runtime](/docs/deployment/security#nodejs-runtime)
- **Runs on platforms without a binary**, such as ARM servers and Intel Macs, and in [FIPS mode](/docs/deployment/fips-mode) on a host that enforces it

## Required Software

- **Node.js** in the supported range: 22.x from 22.22.2, 24.x from 24.15.0, or 26 and newer. EmailEngine's own releases are built and tested on Node.js 24. A release between 22.19.0 and the supported range starts with a warning on the dashboard, and anything older is refused (since v2.89.0; v2.88.0 and earlier run on Node.js 20)
- **Redis** 6.2 or newer, stand-alone, with `maxmemory-policy noeviction` and persistence enabled; see [Redis Configuration](/docs/configuration/redis)

The [system requirements](/docs/installation#system-requirements) are the same as for the other methods.

## Linux

These steps install EmailEngine in `/opt/emailengine` and run it as a systemd service. The application goes into `app/` and the configuration into a `.env` file next to it, so an upgrade replaces only `app/`.

### Step 1: Create the User and Directories

```bash
sudo useradd --system --home /opt/emailengine --shell /usr/sbin/nologin emailengine
sudo mkdir -p /opt/emailengine/app
```

### Step 2: Install EmailEngine

```bash
curl -L https://go.emailengine.app/source-dist.tar.gz | \
  sudo tar xz -C /opt/emailengine/app --no-same-owner
```

For a specific version, use `https://go.emailengine.app/download/v2.99.0/source-dist.tar.gz`. The archive has no top-level directory of its own, and its `node_modules` already holds the production dependencies, so `npm install` is not needed.

### Step 3: Write the Configuration

```bash
sudo tee /opt/emailengine/.env > /dev/null <<EOF
EENGINE_REDIS=redis://127.0.0.1:6379/8
EENGINE_SECRET=$(openssl rand -hex 32)
EENGINE_WORKERS=4
EENGINE_LOG_LEVEL=info
EOF

sudo chown emailengine:emailengine /opt/emailengine/.env
sudo chmod 600 /opt/emailengine/.env
```

Keep a copy of `EENGINE_SECRET`: the credentials EmailEngine stores can only be decrypted with it. [Environment Variables](/docs/configuration/environment-variables) lists what else can go in the file.

### Step 4: Start It Once

A source installation looks for a `.env` file only inside the application directory (since v2.84.2, see [The .env File](/docs/configuration/environment-variables#env-file)). The file here is outside it, so that upgrades leave it alone. Tell Node.js to load it:

```bash
cd /opt/emailengine
sudo -u emailengine node --env-file=.env app/server.js
```

In another terminal:

```bash
curl http://localhost:3000/health
# {"success":true}
```

Stop it with `Ctrl+C`.

### Step 5: Create the systemd Service

Create `/etc/systemd/system/emailengine.service`:

```ini
[Unit]
Description=EmailEngine
Documentation=https://learn.emailengine.app/
# On Debian and Ubuntu the Redis unit is redis-server.service,
# on most other distributions it is redis.service
After=network-online.target redis-server.service
Wants=network-online.target

[Service]
Type=simple
User=emailengine
Group=emailengine
WorkingDirectory=/opt/emailengine
EnvironmentFile=/opt/emailengine/.env
Environment="NODE_OPTIONS=--max-semi-space-size=16"
# "which node" shows the path on this host
ExecStart=/usr/bin/node app/server.js

Restart=always
RestartSec=5
SyslogIdentifier=emailengine
LimitNOFILE=500000

NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=true

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now emailengine
sudo systemctl status emailengine
```

`ProtectHome=true` hides `/home` and `/root` from the service, so it needs a Node.js installed outside them, not one from a version manager such as nvm. The `--max-semi-space-size` option keeps the memory use at startup down on Node.js 24 and newer; see [Node.js Heap](/docs/advanced/performance-tuning#nodejs-heap).

[SystemD Service](/docs/deployment/systemd) covers further hardening, logs, resource limits, and running several instances. Continue with [After Installation](/docs/installation#after-installation) and [Set Up HTTPS](/docs/installation/linux#set-up-https).

## macOS

Install Node.js and Redis with Homebrew, and unpack EmailEngine in your home directory:

```bash
brew install node redis
brew services start redis

mkdir -p ~/emailengine/app
curl -L https://go.emailengine.app/source-dist.tar.gz | tar xz -C ~/emailengine/app
```

Then follow [Configure and Run](/docs/installation/macos#configure-and-run) on the macOS page, with `node --env-file=.env app/server.js` in place of the `emailengine` command.

To [start it at login](/docs/installation/macos#start-at-login), give the launch agent these arguments. `which node` shows the first path; on an Intel Mac it is under `/usr/local`:

```xml
    <key>ProgramArguments</key>
    <array>
        <string>/opt/homebrew/bin/node</string>
        <string>--env-file=.env</string>
        <string>app/server.js</string>
    </array>
```

## Windows

Use [WSL2](/docs/installation/windows#method-2-wsl2) and follow the Linux steps inside it.

## npm

The npm package is the same application with an `emailengine` command:

```bash
sudo npm install -g emailengine-app
emailengine --dbs.redis="redis://127.0.0.1:6379/8"
```

Configure it with command line arguments or with environment variables that are set where it is started, for example with `EnvironmentFile=` in a systemd unit. It does not read a `.env` file from the directory it is started in (since v2.84.2). To upgrade, run the install command again and restart EmailEngine.

## PM2 Instead of systemd

[PM2](https://pm2.keymetrics.io/) can run EmailEngine from the same directory layout. Create `/opt/emailengine/ecosystem.config.js`:

```javascript
module.exports = {
  apps: [
    {
      name: 'emailengine',
      script: './app/server.js',
      cwd: '/opt/emailengine',
      instances: 1,
      exec_mode: 'fork',
      node_args: '--env-file=/opt/emailengine/.env --max-semi-space-size=16',
      kill_timeout: 10000
    }
  ]
};
```

```bash
pm2 start /opt/emailengine/ecosystem.config.js
pm2 save
pm2 startup
```

- `--env-file` is what loads `/opt/emailengine/.env`, so the user PM2 runs as needs read access to that file
- Keep `instances` at `1`. EmailEngine starts its own worker threads, and a second process would compete with the first for the same Redis data
- `kill_timeout` gives EmailEngine 10 seconds to finish the work in flight when it is stopped. The PM2 default is 1.6 seconds

## Using the CLI

A source installation has no `emailengine` command on the path. Run `app/bin/emailengine.js` with the same `.env` as the server, so that it works on the same Redis database:

```bash
cd /opt/emailengine
sudo -u emailengine node --env-file=.env app/bin/emailengine.js tokens issue -d "Prometheus" -s "metrics"
```

The [CLI reference](/docs/configuration/cli) lists the commands.

## Upgrade

Check first that the Node.js on the host is in the range the new release [supports](#required-software). Then unpack the new version next to the old one and swap the directories:

```bash
cd /opt/emailengine
sudo mkdir app.new
curl -L https://go.emailengine.app/source-dist.tar.gz | \
  sudo tar xz -C app.new --no-same-owner

sudo systemctl stop emailengine
sudo mv app app.old
sudo mv app.new app
sudo systemctl start emailengine

curl http://localhost:3000/health
```

With PM2, use `pm2 stop emailengine` and `pm2 start emailengine`. Remove `app.old` once the new version works.

## Building Your Own Docker Image

The EmailEngine repository has the `Dockerfile` the published images are built from. It requires the commit it is building as a build argument, so that the image can report what it was built from (since v2.81.0):

```bash
git clone https://github.com/postalsys/emailengine.git
cd emailengine
docker build --build-arg EE_COMMIT_HASH=$(git rev-parse HEAD) -t emailengine:custom .
```

Run it like the [published image](/docs/installation/docker#docker-run).

## See Also

- [SystemD Service](/docs/deployment/systemd) - Hardening, logs, and resource limits in full
- [Set Up HTTPS](/docs/installation/linux#set-up-https) - The reverse proxy in front of EmailEngine
- [Configuration](/docs/configuration) - Environment variables, configuration files, and prepared settings
- [Performance Tuning](/docs/advanced/performance-tuning) - Worker counts, memory, and connection limits
- [Monitoring](/docs/advanced/monitoring) - Health checks, Prometheus metrics, and what to alert on
