---
title: Windows Installation
description: Install EmailEngine on Windows as a standalone executable and Windows service, or run the Linux build in WSL2
sidebar_position: 4
---

# Installing EmailEngine on Windows

There are two ways to run EmailEngine on Windows. Both need a Redis server, which is not published for Windows itself.

| Method | Redis | Choose it when |
|--------|-------|----------------|
| [Windows executable](#method-1-windows-executable) | A Redis-compatible Windows server such as Memurai | EmailEngine has to run as a native Windows service |
| [WSL2](#method-2-wsl2) | Redis itself, inside the Linux distribution | Everything else, production included: this is the Linux build, so the Linux guides apply |

[Docker Desktop](/docs/installation/docker) works as well, and brings Redis with it.

## Method 1: Windows Executable

Run the commands in PowerShell as administrator. EmailEngine itself does not need administrator rights to run.

### Step 1: Install Redis

[Memurai](https://www.memurai.com/get-memurai) is a Redis-compatible server for Windows. Its installer sets it up as a Windows service that starts right away:

```powershell
memurai-cli ping
# PONG
```

Memurai uses the settings of Redis. Set `maxmemory-policy noeviction` in its configuration file, as described in [Redis Configuration](/docs/configuration/redis#required-redis-configuration).

A Redis in WSL2 or Docker Desktop also works, as long as it answers on `127.0.0.1:6379`:

```powershell
docker run -d --name redis --restart unless-stopped `
  -p 127.0.0.1:6379:6379 -v redis-data:/data `
  redis:7-alpine redis-server --maxmemory-policy noeviction --save 60 1
```

### Step 2: Download EmailEngine

```powershell
New-Item -ItemType Directory -Force "C:\Program Files\EmailEngine"
cd "C:\Program Files\EmailEngine"

curl.exe -L -o emailengine.exe https://go.emailengine.app/emailengine.exe
.\emailengine.exe --version
```

For a specific version, download `https://go.emailengine.app/download/v2.99.0/emailengine.exe`. The executable is signed by Postal Systems OÜ; `Get-AuthenticodeSignature .\emailengine.exe` shows the signature.

### Step 3: Configure EmailEngine

Create a `.env` file next to the executable, with a generated encryption secret:

```powershell
# 32 random bytes as 64 hex characters
$bytes = New-Object byte[] 32
[System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
$secret = -join ($bytes | ForEach-Object { '{0:x2}' -f $_ })

@"
EENGINE_REDIS=redis://127.0.0.1:6379/8
EENGINE_SECRET=$secret
EENGINE_LOG_LEVEL=info
"@ | Out-File -FilePath ".env" -Encoding ascii
```

Keep a copy of `EENGINE_SECRET`: the credentials EmailEngine stores can only be decrypted with it.

EmailEngine reads `.env` from the directory it is started in, which is not necessarily the directory of the executable. Variables that are already set in the environment take precedence over the file. [Environment Variables](/docs/configuration/environment-variables) lists what else can go in it.

:::warning[Save the file without a byte order mark]
Windows PowerShell 5.1 writes a byte order mark with `-Encoding UTF8`, and EmailEngine then ignores the first line of the file without an error. The command above writes ASCII for that reason.
:::

### Step 4: Start It Once

```powershell
.\emailengine.exe
```

In another PowerShell window:

```powershell
curl.exe http://localhost:3000/health
# {"success":true}
```

Stop it with `Ctrl+C`.

### Step 5: Run It as a Windows Service

[NSSM](https://nssm.cc/) runs any executable as a Windows service. Install it with Chocolatey (`choco install nssm`) or from its download page, then create the service:

```powershell
nssm install EmailEngine "C:\Program Files\EmailEngine\emailengine.exe"
nssm set EmailEngine AppDirectory "C:\Program Files\EmailEngine"
nssm set EmailEngine Description "EmailEngine email API"
nssm set EmailEngine Start SERVICE_AUTO_START

nssm start EmailEngine
nssm status EmailEngine
```

`AppDirectory` is the working directory of the service, which is what makes EmailEngine read the `.env` file. `nssm stop EmailEngine` and `nssm restart EmailEngine` control the service, and `nssm remove EmailEngine confirm` removes it.

Open `http://localhost:3000` and continue with [After Installation](/docs/installation#after-installation).

### Upgrade

```powershell
cd "C:\Program Files\EmailEngine"

curl.exe -L -o emailengine-new.exe https://go.emailengine.app/emailengine.exe
nssm stop EmailEngine
Move-Item -Force emailengine-new.exe emailengine.exe
nssm start EmailEngine

.\emailengine.exe --version
```

### Configuration File Instead of .env

EmailEngine also reads a TOML file, named with `--config` or with the `NODE_CONFIG_PATH` environment variable:

```powershell
.\emailengine.exe --config="C:\Program Files\EmailEngine\config.toml"
```

```toml
[service]
secret = "your-secret-key-at-least-32-chars"

[dbs]
redis = "redis://127.0.0.1:6379/8"

[api]
port = 3000

[log]
level = "info"
```

Use the TOML keys, not the variable names: `EENGINE_WORKERS`, for example, is `imap` under `[workers]`. See [Configuration Files](/docs/configuration/cli#configuration-files).

## Method 2: WSL2

### Step 1: Set Up WSL2

In PowerShell as administrator:

```powershell
wsl --install -d Ubuntu
```

Restart Windows if asked, then open the distribution with `wsl -d Ubuntu`. EmailEngine runs as a systemd service, so check that systemd is on: `/etc/wsl.conf` inside the distribution has to contain

```ini
[boot]
systemd=true
```

After changing the file, run `wsl --shutdown` in PowerShell and open the distribution again.

### Step 2: Install EmailEngine

Inside the distribution, follow the [binary method](/docs/installation/linux#method-2-binary-installation) of the Linux guide and the [SystemD Service](/docs/deployment/systemd#manual-setup) setup it leads to. Do not use the automated installer: it needs a public hostname that reaches the machine.

Windows forwards `localhost` to WSL2, so EmailEngine answers at `http://localhost:3000` in a Windows browser.

### Step 3: Start It With Windows

WSL2 starts a distribution on first use, not with Windows, and stops it when no process started from Windows is left in it. systemd services, EmailEngine included, do not keep it running. To start the distribution at logon and keep it up:

1. Press `Win + R`, enter `shell:startup`, and confirm
2. In the folder that opens, create a shortcut with the target `wsl.exe -d Ubuntu --exec sleep infinity`
3. Under the properties of the shortcut, set **Run** to **Minimized**

systemd starts Redis and EmailEngine as soon as the distribution runs.

## See Also

- [After Installation](/docs/installation#after-installation) - Password, license, Service URL, and the first account
- [Linux Installation](/docs/installation/linux) - What the WSL2 method follows
- [Configuration](/docs/configuration) - Environment variables, TOML files, and prepared settings
- [Troubleshooting](/docs/troubleshooting) - Common startup problems
