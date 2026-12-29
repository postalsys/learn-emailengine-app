---
title: macOS Installation
description: Install EmailEngine on Apple Silicon Macs using the signed PKG installer, and start it at login
sidebar_position: 3
---

# Installing EmailEngine on macOS

The PKG installer puts the `emailengine` command on a Mac with Apple Silicon (M1 or newer). It bundles Node.js 24, so it runs on the macOS releases Node.js 24 supports. To run EmailEngine on a Node.js of your own instead, see [Source Installation](/docs/installation/source#macos).

:::note[Intel Macs]
Version 2.98.0 is the last one with an installer for Intel Macs. You can still [download it](https://go.emailengine.app/download/v2.98.0/emailengine.pkg). To run a newer version on an Intel Mac, use the [Docker image](/docs/installation/docker) or run EmailEngine from [source](/docs/installation/source).
:::

## Install Redis

EmailEngine needs Redis, which the package does not include. With [Homebrew](https://brew.sh/):

```bash
brew install redis
brew services start redis

redis-cli ping
# PONG
```

## Install EmailEngine

Download [emailengine.pkg](https://go.emailengine.app/emailengine.pkg) and double-click it, or use the terminal:

```bash
curl -LO https://go.emailengine.app/emailengine.pkg
sudo installer -pkg emailengine.pkg -target /

emailengine --version
```

The package installs one file, `/usr/local/bin/emailengine`, and asks for an administrator password because that directory belongs to root. It creates no configuration and no launch agent.

For a specific version, download `https://go.emailengine.app/download/v2.100.0/emailengine-arm.pkg`. Under a version number, the Apple Silicon package is named `emailengine-arm.pkg`.

The package is signed and notarized, so macOS opens it without a warning. To check that yourself:

```bash
pkgutil --check-signature emailengine.pkg
spctl -a -vv -t install emailengine.pkg
```

The first command names the certificate and reports `Notarization: trusted by the Apple notary service`. The second answers `accepted` with `source=Notarized Developer ID`.

## Configure and Run

EmailEngine reads a `.env` file from the directory it is started in. Create a directory for it, with a generated encryption secret:

```bash
mkdir -p ~/emailengine && cd ~/emailengine
cat > .env <<EOF
EENGINE_REDIS=redis://127.0.0.1:6379/8
EENGINE_SECRET=$(openssl rand -hex 32)
EENGINE_LOG_LEVEL=info
EOF
chmod 600 .env
```

Keep a copy of `EENGINE_SECRET`: the credentials EmailEngine stores can only be decrypted with it. Start EmailEngine from the same directory:

```bash
cd ~/emailengine
emailengine
```

In another terminal:

```bash
curl http://localhost:3000/health
# {"success":true}
```

Open `http://localhost:3000` and continue with [After Installation](/docs/installation#after-installation). `Ctrl+C` stops EmailEngine.

## Start at Login

A launch agent starts EmailEngine when you log in and restarts it if it exits. Create it with your home directory filled in, because launchd does not expand `~`:

```bash
cat > ~/Library/LaunchAgents/com.emailengine.plist <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>Label</key>
    <string>com.emailengine</string>
    <key>ProgramArguments</key>
    <array>
        <string>/usr/local/bin/emailengine</string>
    </array>
    <key>WorkingDirectory</key>
    <string>$HOME/emailengine</string>
    <key>RunAtLoad</key>
    <true/>
    <key>KeepAlive</key>
    <true/>
    <key>StandardOutPath</key>
    <string>$HOME/Library/Logs/emailengine.log</string>
    <key>StandardErrorPath</key>
    <string>$HOME/Library/Logs/emailengine.log</string>
</dict>
</plist>
EOF
```

`WorkingDirectory` is what makes EmailEngine read the `.env` file from the previous section. Load the agent and check it:

```bash
launchctl load ~/Library/LaunchAgents/com.emailengine.plist

launchctl list | grep emailengine
tail -f ~/Library/Logs/emailengine.log
```

After changing `.env`, run `launchctl kickstart -k gui/$(id -u)/com.emailengine` to restart EmailEngine.

## Upgrade

Install the new package over the old one and restart EmailEngine:

```bash
curl -LO https://go.emailengine.app/emailengine.pkg
sudo installer -pkg emailengine.pkg -target /
launchctl kickstart -k gui/$(id -u)/com.emailengine
```

## See Also

- [After Installation](/docs/installation#after-installation) - Password, license, Service URL, and the first account
- [Source Installation](/docs/installation/source) - Running EmailEngine on a Node.js of your own
- [Configuration](/docs/configuration) - Environment variables and prepared settings
- [Troubleshooting](/docs/troubleshooting) - Common startup problems
