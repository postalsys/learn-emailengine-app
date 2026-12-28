---
title: Command Line Interface (CLI)
description: Reference of the emailengine command - tokens, licenses, passwords, account export, encryption, and the arguments that start the server
sidebar_position: 10
---

# EmailEngine CLI

The `emailengine` command starts the server and runs the administration commands on this page: tokens, licenses, the admin password, account export and encryption.

## Commands

| Command | Does |
|---------|------|
| `emailengine` | [Starts the server](#all-server-arguments) |
| `emailengine tokens issue`, `export`, `import` | [Creates and moves access tokens](#token-management) |
| `emailengine license`, `license export`, `license import` | [Prints the license terms, moves the license key](#license-management) |
| `emailengine password` | [Sets the admin password](#password-management) |
| `emailengine export` | [Prints an account with its credentials](#account-export) |
| `emailengine encrypt` | [Encrypts, decrypts or re-encrypts the stored secrets](#encrypt-command) |
| `emailengine scan` | [Counts Redis keys by pattern](#redis-keyspace-scan) |
| `emailengine check-bounce` | [Analyzes a bounce email](#bounce-email-analysis) |
| `emailengine help [command]` | Shows the options of a command, or everything. Also `--help` and `-h` |
| `emailengine version` | Prints the version. Also `--version` and `-v` |

Help is printed on stderr. `--help` works only on its own: `emailengine tokens --help` runs the `tokens` command, so use `emailengine help tokens`. An unknown command exits with status 1.

## Running the Commands

The administration commands talk to Redis directly. The server does not have to be running, and they can run on any machine that reaches the database.

Where to find the command:

- **Prebuilt binary:** the [downloaded file](/docs/installation) is the `emailengine` command
- **Docker:** run it inside the container, which already has the Redis URL and the encryption secret: `docker compose exec emailengine node bin/emailengine.js help`
- **npm:** `npm install -g emailengine-app` installs the command
- **Source:** `node bin/emailengine.js` in the application directory

### Common Options

| Option | Environment variable | Needed by |
|--------|----------------------|-----------|
| `--dbs.redis` | `EENGINE_REDIS` | Every command except `help`, `version` and `check-bounce`. Use the database number of the instance too; the default is `redis://127.0.0.1:6379/8` |
| `--service.secret` | `EENGINE_SECRET` | `export` and `encrypt`, when the instance encrypts its credentials. Tokens are stored as hashes, and licenses and passwords do not involve the secret |

The [Redis page](/docs/configuration/redis#connection-string-format) describes the URL format. Only `redis://` and `rediss://` (TLS) URLs to a single server work, not Redis Sentinel or Redis Cluster.

:::note[Give files as absolute paths]
Since v2.84.2, npm, source and Docker installs run in the application directory, wherever the command was started. A relative path, such as the one given to `check-bounce` or `--config`, is resolved against that directory, and so is a [`.env` file](/docs/configuration/environment-variables#env-file). The prebuilt binaries use the directory they are started in.
:::

## Token Management

### Issue Token

Create a new access token:

```bash
emailengine tokens issue [options]
```

**Options:**

| Option          | Short | Description           | Default  |
| --------------- | ----- | --------------------- | -------- |
| `--description` | `-d`  | Token description | `Generated at <timestamp>` |
| `--scope`       | `-s`  | One of `*`, `api`, `metrics`, `smtp`, `imap-proxy`, `mcp-manage:<level>`, `mcp:<level>`. Repeat the flag for several | `*` |
| `--account`     | `-a`  | Bind the token to one account | None |
| `--dbs.redis`   |       | Redis connection      | `redis://127.0.0.1:6379/8` |

**Examples:**

```bash
# System-wide token with full access
emailengine tokens issue \
  -d "Admin token" \
  -s "*" \
  --dbs.redis="redis://127.0.0.1:6379/8"

# API-only token
emailengine tokens issue \
  -d "API token" \
  -s "api" \
  --dbs.redis="redis://127.0.0.1:6379/8"

# Account-specific token
emailengine tokens issue \
  -d "User token for john@example.com" \
  -s "api" \
  -a "user123" \
  --dbs.redis="redis://127.0.0.1:6379/8"

# Metrics-only token
emailengine tokens issue \
  -d "Prometheus metrics" \
  -s "metrics" \
  --dbs.redis="redis://127.0.0.1:6379/8"

# MCP token that can observe the instance and read mail
emailengine tokens issue \
  -d "MCP client" \
  -s "mcp-manage:observe" \
  -s "mcp:read" \
  --dbs.redis="redis://127.0.0.1:6379/8"
```

**Available scopes:**

- `"*"` - Full access (all operations)
- `"api"` - API calls only
- `"metrics"` - Prometheus metrics endpoint only
- `"smtp"` - SMTP gateway access
- `"imap-proxy"` - IMAP proxy access
- `"mcp-manage:<level>"` - [MCP](/docs/mcp) instance management tools, at the level `observe`, `operate`, or `administer`
- `"mcp:<level>"` - [MCP](/docs/mcp) email access tools, at the level `read`, `drafts` (since v2.92.0), `mail`, or `full`

The two MCP scopes give no access to the REST API. Each one requires an access level after a colon, and the token carries the explicit list of grants that level stands for, the same list the admin interface and the MCP consent page mint, so it does not widen when a later release adds tools. Both MCP scopes can be issued in one token, but neither can be combined with a non-MCP scope, because one permissions record covers the whole token; issue separate tokens, or use `POST /v1/tokens` with an explicit permissions record. Pair an `mcp` token with `-a` to bind it to one account. See [MCP Access Control](/docs/mcp/access-control) for what each level allows.

Before v2.82.1, `mcp-manage` could not be issued here, and `-s mcp` issued a token with no permissions record that reached every tool the scope allowed. Since v2.82.1, a scope given without a level, such as `-s mcp`, is refused, so scripts that issued `mcp` tokens need a level added.

**Output:**

The token value, on stdout, with no trailing newline:

```text
f05d76644ea39c4a2ee33e7bffe55808b716a34b51d67b388c7d60498b0f89bc
```

### Export Token

Export token data for backup or transfer:

```bash
emailengine tokens export [options]
```

**Options:**

| Option        | Short | Description            |
| ------------- | ----- | ---------------------- |
| `--token`     | `-t`  | Access token to export |
| `--dbs.redis` |       | Redis connection       |

**Example:**

```bash
emailengine tokens export \
  -t "f05d76644ea39c4a2ee33e7bffe55808b716a34b51d67b388c7d60498b0f89bc" \
  --dbs.redis="redis://127.0.0.1:6379/8"
```

**Output:**

The token record, msgpack-encoded and base64url-encoded, on stdout:

```text
hKJpZNlAMzAxZThjNTFhZjgxM2Q3MzUxNTYzYTFlM2I1NjVkYmEzZWJjMzk4ZjI4OWZjNjgzN
```

### Import Token

Import previously exported token data:

```bash
emailengine tokens import [options]
```

**Options:**

| Option        | Short | Description                  |
| ------------- | ----- | ---------------------------- |
| `--token`     | `-t`  | Exported token data (base64url) |
| `--dbs.redis` |       | Redis connection             |

**Example:**

```bash
emailengine tokens import \
  -t "hKJpZNlAMzAxZThjNTFhZjgxM2Q3MzUxNTYzYTFlM2I1NjVkYmEzZWJjMzk4ZjI4OWZjNjgzN" \
  --dbs.redis="redis://127.0.0.1:6379/8"
```

**Output:**

```text
Token was imported
```

**Important:** Use the exported data, not the original token. The same exported value is what `EENGINE_PREPARED_TOKEN` accepts.

## License Management

### Show the License Text

```bash
emailengine license
```

This prints the version on stdout and the EmailEngine license agreement on stderr, so `emailengine license 2>/dev/null` leaves you with just the version string. It reports the terms EmailEngine is distributed under, not the license key installed on an instance.

For the installed key, read [`GET /v1/license`](/docs/api/get-v-1-license), which returns whether the license is `active`, its `type`, and the `details` of the key, or open the License page in the admin interface.

### Export License

Export the installed license key for backup or transfer:

```bash
emailengine license export --dbs.redis="redis://127.0.0.1:6379/8"
```

**Output:**

The key as one base64url string on stdout. When no license is installed the command reports `Failed to load license information` on stderr and exits with status 1.

```text
eyJsaWNlbnNlIjoiZXlKaGJHY2lPaUpJVXpJMU5pSXNJblI1Y0NJNklrcFhWQ0o5
```

### Import License

Import license key:

```bash
emailengine license import [options]
```

**Options:**

| Option        | Short | Description         |
| ------------- | ----- | ------------------- |
| `--license`   | `-l`  | The license key, either the `BEGIN LICENSE` block or the string from `license export` |
| `--dbs.redis` |       | Redis connection    |

**Example:**

```bash
emailengine license import \
  -l "eyJsaWNlbnNlIjoiZXlKaGJHY2lPaUpJVXpJMU5pSXNJblI1Y0NJNklrcFhWQ0o5" \
  --dbs.redis="redis://127.0.0.1:6379/8"
```

**Output:**

```text
License key was imported
```

A key that fails verification is reported as `Failed to import license information` and the command exits with status 1. Both success and failure messages go to stderr.

A Developer plan or Starter key works on one server at a time. Before importing one on a different server, release it with **Release from this server** on the [License keys](https://postalsys.com/licenses) page; otherwise the new server is answered `LicenseBoundElsewhere` and pauses. A server restored with its own Redis database keeps its server ID and needs no release. See [One server per key](/docs/licensing#one-server-per-key).

See [Prepared License](/docs/configuration/prepared-settings/license) for automated setup.

## Password Management

Set or reset the admin password:

```bash
emailengine password [options]
```

**Options:**

| Option        | Short | Description                                 |
| ------------- | ----- | ------------------------------------------- |
| `--password`  | `-p`  | Password to set (auto-generated if omitted) |
| `--hash`      | `-r`  | Print the password hash instead of the password |
| `--dbs.redis` |       | Redis connection                            |

**Examples:**

```bash
# Set specific password
emailengine password \
  -p "MySecurePassword123" \
  --dbs.redis="redis://127.0.0.1:6379/8"

# Auto-generate password
emailengine password \
  --dbs.redis="redis://127.0.0.1:6379/8"

# Get password hash for prepared settings
emailengine password \
  -p "MySecurePassword123" \
  -r \
  --dbs.redis="redis://127.0.0.1:6379/8"
```

**Auto-generated output:**

```text
5b0c9b3e5f0d4a7c8e1f2a3b4c5d6e7f
```

**Hash output (with `-r`):**

```text
JHBia2RmMi1zaGEyNTYkaT02MDAwMDAkMEwwRUVtSkZPNC8vSmtDWlZDTTRTUSRiNCt3QURwWVhOL0ZDUndtMW1QcDdqRkhqR2tjdndxaDBKWFFpS1ZxQTRr
```

**Notes:**

- Minimum 8 characters
- Auto-generated passwords are 32 hex characters
- The hash is a PBKDF2-SHA256 string, base64url-encoded, and is what `EENGINE_PREPARED_PASSWORD` accepts
- Resetting the password also disables TOTP two-factor authentication, removes every registered passkey, and ends every admin session
- `-r` changes only what is printed. The command still sets the password in the Redis database it connects to, so to produce a hash for another instance, point `--dbs.redis` at a database you mean to change

See [Reset Password](/docs/configuration/reset-password) for details.

## Account Export

Export account data including credentials:

```bash
emailengine export [options]
```

**Options:**

| Option             | Short | Description                               |
| ------------------ | ----- | ----------------------------------------- |
| `--account`        | `-a`  | Account identifier                        |
| `--dbs.redis`      |       | Redis connection                          |
| `--service.secret` |       | Encryption secret (if encryption enabled) |

**Example:**

```bash
emailengine export \
  -a "user123" \
  --dbs.redis="redis://127.0.0.1:6379/8" \
  --service.secret="my-encryption-secret"
```

**Output:** the account record as JSON, on stdout.

:::danger[The export is decrypted]
Passing `--service.secret` is what lets the command read the stored values, and what it writes is the decrypted result: the IMAP password or the OAuth2 refresh token in cleartext. Redirect it to a file only where that file is protected the way a credential store would be, and delete it when the migration is done.
:::

## Encryption Management {#encrypt-command}

Turn encryption of the stored secrets on or off, or change the encryption secret. One run rewrites the encrypted values the instance holds: the encrypted settings values, account credentials (except CalDAV and CardDAV passwords, as of v2.99.0), SMTP gateway passwords, OAuth2 application secrets, the target URL and custom headers of webhook routes, the Let's Encrypt account and domain keys, and the private keys of an uploaded or self-signed TLS certificate.

```bash
emailengine encrypt [options]
```

**Options:**

| Option             | Description                                               |
| ------------------ | --------------------------------------------------------- |
| `--service.secret` | New encryption secret. Leave out to remove encryption     |
| `--decrypt`        | Old secret for decrypting. Repeat the flag if values were encrypted with different secrets |
| `--dbs.redis`      | Redis connection (required)                               |

Running it with neither option prints the usage text and changes nothing. An `EENGINE_SECRET` in the environment wins over `--service.secret`, so clear or change the variable where it is set, for example in the environment of a container. [Changing the encryption secret](/docs/deployment/encryption#changing-encryption-secret) walks through a rotation and names what the command does not cover.

**Enable encryption:**

```bash
emailengine encrypt \
  --service.secret="new-encryption-key" \
  --dbs.redis="redis://127.0.0.1:6379/8"
```

**Change encryption key:**

```bash
emailengine encrypt \
  --service.secret="new-key" \
  --decrypt="old-key" \
  --dbs.redis="redis://127.0.0.1:6379/8"
```

**Migrate from multiple old keys:**

```bash
emailengine encrypt \
  --service.secret="new-key" \
  --decrypt="old-key-1" \
  --decrypt="old-key-2" \
  --decrypt="old-key-3" \
  --dbs.redis="redis://127.0.0.1:6379/8"
```

**Disable encryption:**

```bash
emailengine encrypt \
  --decrypt="current-key" \
  --dbs.redis="redis://127.0.0.1:6379/8"
```

**Rewrite values under the current key derivation:**

```bash
emailengine encrypt \
  --service.secret="current-key" \
  --dbs.redis="redis://127.0.0.1:6379/8"
```

A value whose key was derived with scrypt by an earlier release is rewritten with PBKDF2 even though the key is unchanged; a value already under the current derivation and key is left as it is. This is required before moving an instance to a host in [FIPS mode](/docs/deployment/fips-mode).

The command reports each updated record as it goes (`<account>: updated`, `Gateway <id>: updated`, and so on) and finishes each pass with a count, such as `Updated 2/3 accounts`, `Updated 0/1 SMTP gateways`, `Updated 1/1 OAuth2 apps` and `Updated 0/0 webhook routes`. A value it cannot decrypt with any of the given secrets is reported as `Could not process ... Check decryption secrets.` on stderr and left as it is.

**Important:**

- Back up your data before encryption changes
- Stop EmailEngine first, and start it with the new secret afterwards
- Changing keys requires access to the old key or keys

## Redis Keyspace Scan

Scan Redis and count keys by pattern:

```bash
emailengine scan --dbs.redis="redis://127.0.0.1:6379/8"
```

**Output:** CSV on stdout with a `KEY,COUNT` header. Account IDs, hashes, numbers, email addresses, and dates in key names are replaced with placeholders so that keys of the same kind are counted together; progress and the final `Checked N keys` line go to stderr.

**Example output:**

```csv
KEY,COUNT
"iad:hash(16)",150
"ia:accounts",1
"settings",1
"bull:submit:*",42
```

## Bounce Email Analysis

Analyze an EML file to detect bounce information:

```bash
emailengine check-bounce [options]
```

**Options:**

| Option   | Short | Description                |
| -------- | ----- | -------------------------- |
| `--file` | `-f`  | Path to EML file to analyze |

**Examples:**

```bash
# Analyze a bounce email
emailengine check-bounce /path/to/bounce.eml

# Using the --file option
emailengine check-bounce --file /path/to/bounce.eml
emailengine check-bounce -f /path/to/bounce.eml
```

**Output:** a JSON object with the fields the bounce detector could extract:

- `recipient` - The email address that bounced
- `action` - The delivery action from the report, for example `failed` or `delayed`
- `response.message` - The error message from the remote server
- `response.status` - Enhanced status code, for example `5.1.1`
- `response.source` - Where the diagnostic code came from
- `response.category` - Classifier label, for example `user_unknown` or `mailbox_full`
- `response.recommendedAction` - One of `remove`, `retry`, `retry_different_ip`, `fix_configuration`, `review`, `remove_content`
- `response.blocklist` and `response.retryAfter` - Set when the classifier recognized a blocklist listing or a retry hint
- `mta` - The mail server that reported the failure
- `queueId` - Queue ID from the sending MTA, when present
- `messageId` - Message-ID of the original message
- `messageHeaders` - The headers of the original message, when the report includes them

Fields that could not be determined are left out. A file that is not a bounce produces `{}`.

**Example output:**

```json
{
  "recipient": "user@example.com",
  "action": "failed",
  "response": {
    "message": "550 5.1.1 User unknown",
    "status": "5.1.1",
    "source": "smtp",
    "category": "user_unknown",
    "recommendedAction": "remove"
  },
  "mta": "mx.example.com",
  "messageId": "<original@example.com>"
}
```

:::tip
This command uses the same bounce detection and classification as EmailEngine's automatic bounce handling, so its output matches what a [`messageBounce`](/docs/webhooks/messagebounce) webhook would carry for the same message.
:::

## Starting the Server {#all-server-arguments}

`emailengine` with no command starts the server:

```bash
emailengine \
  --dbs.redis="redis://127.0.0.1:6379/8" \
  --api.host="0.0.0.0" \
  --api.port=3000 \
  --workers.imap=8 \
  --log.level="info"
```

Every configuration key can be given as `--section.key=value`. An `EENGINE_*` environment variable for the same key wins over the argument; the [mapping table](/docs/configuration/environment-variables#environment-variable-to-cli-mapping) pairs them up.

### Arguments Listed by `--help`

**General**

| Option | Description | Default |
|--------|-------------|---------|
| `--dbs.redis` | Redis connection URL | `redis://127.0.0.1:6379/8` |
| `--workers.imap` | Account worker threads. `cpus` uses one per CPU core | `4` |
| `--settings` | Pre-configured settings as a JSON string | None |
| `--service.secret` | Key for encrypting stored credentials | None |
| `--service.commandTimeout` | Maximum time for an IMAP command | `10s` |
| `--service.setupDelay` | Delay between assigning connections to workers | `0ms` |
| `--log.level` | Logging level | `trace` |
| `--log.raw` | Log raw IMAP traffic, including message content. See [Raw Protocol Logging](/docs/configuration/environment-variables#raw-protocol-logging) | `false` |
| `--workers.webhooks` | Webhook worker threads | `1` |
| `--workers.submit` | Submission worker threads | `1` |
| `--workers.export` | Export worker threads. `EENGINE_WORKERS_EXPORT` since v2.82.1 | `1` |
| `--workers.api` | API worker threads. Anything above 1 needs `SO_REUSEPORT`, so it falls back to 1 off Linux. `cpus` is accepted | `1` |

**API server**

| Option | Description | Default |
|--------|-------------|---------|
| `--api.host` | Bind address | `127.0.0.1` |
| `--api.port` | Port | `3000` |
| `--api.maxSize` | Maximum attachment size when submitting or uploading | `5M` |
| `--api.maxBodySize` | Maximum request body for message uploads | `50M` |
| `--api.maxPayloadTimeout` | Time allowed to receive a request body | `10s` |
| `--api.proxy` | Trust `X-Forwarded-For` from the reverse proxy in front of the API. Seeds the **Behind reverse proxy** setting on first start; when the argument, the config key and `EENGINE_API_PROXY` are all absent, the setting starts out enabled | Unset |
| `--api.tls.certPath` | Path to the TLS certificate. Setting it serves the API and admin interface over HTTPS | None |
| `--api.tls.keyPath` | Path to the TLS private key | None |

**Background tasks**

| Option | Description | Default |
|--------|-------------|---------|
| `--queues.notify` | Concurrent webhook deliveries | `1` |
| `--queues.submit` | Concurrent email submissions | `1` |
| `--queues.export` | Concurrent exports per export worker | `1` |

**SMTP server**

| Option | Description | Default |
|--------|-------------|---------|
| `--smtp.enabled` | Enable the [SMTP submission server](/docs/sending/smtp-interface) | `false` |
| `--smtp.secret` | Shared SMTP password accepted for all accounts | None |
| `--smtp.host` | Bind address | `127.0.0.1` |
| `--smtp.port` | Port | `2525` |
| `--smtp.proxy` | Accept the HAProxy PROXY protocol | `false` |
| `--smtp.maxMessageSize` | Maximum accepted email size | `25M` |

`--smtp.enabled`, `--smtp.secret`, `--smtp.host`, `--smtp.port` and `--smtp.proxy` only seed the SMTP server settings on a first start. They are deprecated since v2.86.0 and will be removed after 2027-01-01, together with the matching `[smtp]` configuration-file keys and `EENGINE_SMTP_*` variables; configure the SMTP server under **Configuration** > **SMTP server** instead.

**MCP**

| Option | Description | Default |
|--------|-------------|---------|
| `--mcp.enabled` | Register the [MCP endpoint](/docs/mcp) routes. A deployment gate, not the on switch: the `mcpEnabled` setting still has to be turned on | `true` |

### Other Arguments

EmailEngine also reads these, which `--help` does not list:

| Option | Environment Variable | Description | Default |
|--------|----------------------|-------------|---------|
| `--submitDelay` | `EENGINE_SUBMIT_DELAY` | Minimum time between two sends across the instance | None |
| `--service.fetchBatchSize` | `EENGINE_FETCH_BATCH_SIZE` | Messages per fetch batch during sync | `1000` |
| `--licensePath` | none | Path to a license key file to load and verify at startup. A file that fails verification stops EmailEngine with exit status 13 | None |
| `--preparedLicense`, `--preparedToken`, `--preparedPassword` | `EENGINE_PREPARED_LICENSE`, `EENGINE_PREPARED_TOKEN`, `EENGINE_PREPARED_PASSWORD` | The [prepared settings](/docs/configuration/prepared-settings) in argument form | None |
| `--api.cspMode` | `EENGINE_CSP_MODE` | How the Content-Security-Policy is delivered: `enforce`, `report-only` or `off`. Since v2.79.9 | `enforce` |
| `--cors.origin` | `EENGINE_CORS_ORIGIN` | Allowed CORS origins | None |
| `--cors.maxAge` | `EENGINE_CORS_MAX_AGE` | CORS preflight cache time | `60s` |
| `--smtp.maxClients` | `EENGINE_SMTP_MAX_CLIENTS` | Concurrent connections the SMTP server accepts. Since v2.79.9 | `100` |
| `--imap.maxClients` | `EENGINE_IMAPPROXY_MAX_CLIENTS` | Concurrent connections the IMAP proxy accepts. The section is `imap`, not `imap-proxy`. Since v2.79.9 | `1000` |
| `--calendarContacts.enabled` | `EENGINE_CALENDAR_CONTACTS_ENABLED` | Register the [calendars, contacts and tasks](/docs/calendars-contacts) feature. `false` leaves its routes, fields, admin pages, webhook events and MCP tools out. Since v2.93.0 | `true` |
| `--imap-proxy.enabled`, `--imap-proxy.host`, `--imap-proxy.port`, `--imap-proxy.secret`, `--imap-proxy.proxy` | `EENGINE_IMAP_PROXY_ENABLED`, `EENGINE_IMAP_PROXY_HOST`, `EENGINE_IMAP_PROXY_PORT`, `EENGINE_IMAP_PROXY_SECRET`, `EENGINE_IMAP_PROXY_PROXY` | The [IMAP proxy](/docs/receiving/imap-proxy-server) listener, with the same meaning as the SMTP server options | `false`, `127.0.0.1`, `2993`, none, `false` |

The IMAP proxy runs as a single worker started by the `imapProxyServerEnabled` setting; there is no worker count for it.

## Configuration Files

A TOML file holds the same keys as the arguments: `--api.port=3000` is `port = 3000` under `[api]`.

```toml
# /etc/emailengine/config.toml

# Database configuration
[dbs]
redis = "redis://redis.example.com:6379/8"

# API server configuration
[api]
host = "0.0.0.0"
port = 3000
proxy = true
maxSize = "20M"

# Worker configuration
[workers]
imap = 8
webhooks = 4
submit = 2

# Logging
[log]
level = "info"

# Service settings
[service]
secret = "your-generated-secret"
commandTimeout = "30s"
```

Load it with `--config`, or name it in the `NODE_CONFIG_PATH` environment variable. Use an absolute path:

```bash
emailengine --config=/etc/emailengine/config.toml
```

An argument wins over the file, and an environment variable wins over both. [Configuration Precedence](/docs/configuration#configuration-precedence) lists every layer in order. The file is read by the CLI commands as well, so a command run with the same `--config` finds the Redis database of the instance.

## Script Examples

### Back Up a License, Tokens and Accounts

A copy of the Redis database is the complete [backup](/docs/configuration/redis#backups) of an instance. To save or move single items instead, export them one by one. The CLI has no command that lists tokens or accounts, so the script needs the token values and account IDs as input. Account IDs can come from `GET /v1/accounts`.

```bash
#!/bin/bash
# backup-emailengine.sh

REDIS_URL="redis://redis.example.com:6379/8"
BACKUP_DIR="/backups/emailengine/$(date +%Y%m%d)"

mkdir -p "$BACKUP_DIR"

# Export the license
emailengine license export \
  --dbs.redis="$REDIS_URL" \
  > "$BACKUP_DIR/license.txt"

# Export tokens, one per line in tokens.txt
while read -r TOKEN; do
  emailengine tokens export \
    -t "$TOKEN" \
    --dbs.redis="$REDIS_URL" \
    >> "$BACKUP_DIR/tokens.txt"
  echo >> "$BACKUP_DIR/tokens.txt"
done < tokens.txt

# Export accounts, one ID per line in accounts.txt
while read -r ACCOUNT; do
  emailengine export \
    -a "$ACCOUNT" \
    --dbs.redis="$REDIS_URL" \
    --service.secret="$ENCRYPTION_SECRET" \
    > "$BACKUP_DIR/account-$ACCOUNT.json"
done < accounts.txt
```

### Rotate a Token

The CLI can issue tokens but not delete them, so revoke the old one with [`DELETE /v1/tokens/{token}`](/docs/api/delete-v-1-tokens-token) once the new one is in place.

```bash
#!/bin/bash
# rotate-token.sh <old-token> <redis-url>

OLD_TOKEN="$1"
REDIS_URL="$2"

# Create the replacement
NEW_TOKEN=$(emailengine tokens issue \
  -d "Rotated token $(date +%Y%m%d)" \
  -s "api" \
  --dbs.redis="$REDIS_URL")

echo "New token: $NEW_TOKEN"

# Revoke the old one through the API, using the new token
curl -fsS -X DELETE \
  -H "Authorization: Bearer $NEW_TOKEN" \
  "https://emailengine.example.com/v1/tokens/$OLD_TOKEN"
```

## See Also

- [Environment Variables](/docs/configuration/environment-variables) - The same settings as environment variables, plus those with no CLI equivalent
- [Configuration Overview](/docs/configuration) - How config files, environment variables, and CLI arguments combine
- [Prepared Settings](/docs/configuration/prepared-settings) - Provisioning license, token, and password without manual setup
- [Reset Password](/docs/configuration/reset-password) - The `password` command in detail
- [Access Tokens](/docs/api-reference/access-tokens) - What `tokens issue` produces and how scopes work
