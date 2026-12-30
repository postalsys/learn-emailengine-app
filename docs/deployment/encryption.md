---
title: Secret Encryption
sidebar_position: 12
description: Encrypt the passwords, OAuth2 tokens and other secrets EmailEngine stores in Redis - turning encryption on, changing or removing the secret, and where to keep it
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Secret Encryption

EmailEngine stores account passwords, OAuth2 tokens, and other credentials in Redis. By default they are stored in cleartext. Set the `EENGINE_SECRET` environment variable to have them encrypted with AES-256-GCM, so that a copy of the Redis data or of a backup does not reveal them.

**Data encryption** under **Configuration** > **Security** shows whether encryption is on. It cannot be changed there, only with the variable.

:::danger[Do not lose the secret]
Nothing can decrypt the stored credentials without it. If it is lost, every account has to be connected again. Keep a copy in a password manager or a secret manager, not only on the server.
:::

## Turn Encryption On

### On a New Instance

Generate a secret, and set it before you connect the first account:

```bash
openssl rand -hex 32
```

<Tabs>
<TabItem value="systemd" label="systemd" default>

Put it in the [environment file](/docs/deployment/systemd#3-write-the-environment-file) of the service, which only root can read:

```bash
# /etc/emailengine/emailengine.env
EENGINE_SECRET=your-generated-secret
```

</TabItem>
<TabItem value="compose" label="Docker Compose">

Put it in the `.env` file next to `docker-compose.yml`. The [official Compose file](/docs/installation/docker) passes it on and does not start without it:

```bash
EENGINE_SECRET=your-generated-secret
```

</TabItem>
<TabItem value="kubernetes" label="Kubernetes">

Store it in a Secret and refer to it from the Deployment; see [Kubernetes](/docs/deployment/kubernetes#1-create-the-namespace-and-secret).

</TabItem>
<TabItem value="file" label="Mounted file">

Name the file in `EENGINE_SECRET_FILE`, for example with a Docker Swarm secret:

```bash
openssl rand -hex 32 | docker secret create ee_encryption_key -

docker service create \
  --name emailengine \
  --secret ee_encryption_key \
  --env EENGINE_SECRET_FILE=/run/secrets/ee_encryption_key \
  --env EENGINE_REDIS=redis://redis-host:6379/8 \
  postalsys/emailengine:v2
```

</TabItem>
</Tabs>

Then start or restart EmailEngine. The log contains the warning `No encryption secret is configured` as long as it does not find a secret.

:::note[A .env file is not found everywhere]
Only the prebuilt binaries read a `.env` file from the directory they are started in. Source, npm, and Docker installations look for it in the application directory (since v2.84.2). See [The .env File](/docs/configuration/environment-variables#env-file).
:::

### On an Instance With Accounts

After you set the secret, new values are encrypted, and EmailEngine keeps reading the existing cleartext ones. Those stay in cleartext until they are saved again, which for a mailbox password may be never. Encrypt them with the `encrypt` command:

1. Stop EmailEngine and [back up Redis](/docs/configuration/redis#backups)
2. Run the command with the new secret, against the Redis database EmailEngine uses:

   ```bash
   emailengine encrypt \
     --dbs.redis="redis://127.0.0.1:6379/8" \
     --service.secret="your-generated-secret"
   ```

3. Add the secret to the configuration of EmailEngine, and start it

Before v2.99.1 the command skipped the CalDAV and CardDAV passwords of [IMAP accounts](/docs/calendars-contacts/caldav-carddav), so they stayed in cleartext. If you ran it on an earlier version while such accounts existed, run it again after upgrading.

The command needs only a connection to Redis, so it can run on another machine. With Docker, start it from the image:

```bash
docker run --rm postalsys/emailengine:v2 node bin/emailengine.js encrypt \
  --dbs.redis="redis://redis-host:6379/8" \
  --service.secret="your-generated-secret"
```

For a source installation, run `node app/bin/emailengine.js encrypt`.

## Changing Encryption Secret

Change the secret when someone who should not know it might, or when a policy requires it.

1. Stop EmailEngine and [back up Redis](/docs/configuration/redis#backups)
2. Run `encrypt` with the new secret in `--service.secret` and the old one in `--decrypt`:

   ```bash
   emailengine encrypt \
     --dbs.redis="redis://127.0.0.1:6379/8" \
     --service.secret="new-secret" \
     --decrypt="old-secret"
   ```

   If some values were encrypted with another secret, for example after an unfinished change, repeat `--decrypt` for each old secret

3. [Check the output](#check-the-output) for values that could not be processed
4. Replace the secret in the configuration of EmailEngine, and start it
5. Check that the accounts connect, then delete the old secret. Backups from before the change still need it

Before v2.99.1 the command skipped the CalDAV and CardDAV passwords of [IMAP accounts](/docs/calendars-contacts/caldav-carddav), so they stayed encrypted with the old secret. If you changed the secret on an earlier version while such accounts existed, upgrade and run the same command again with the old secret in `--decrypt`.

:::warning[EENGINE_SECRET wins over --service.secret]
If `EENGINE_SECRET` still holds the old secret, in the shell, in a container or in a `.env` file, the command ignores `--service.secret` and writes the values back with the old one. Unset the variable first. `EENGINE_REDIS` takes precedence over `--dbs.redis` in the same way.
:::

### Change the Secret in the Console

The [terminal console](/docs/configuration/console) (since v2.100.0) does steps 2 and 3 with **Change encryption secret** (**Change the secret** before v2.101.0), also on an instance that has no secret yet. Stop EmailEngine and back up Redis first.

![The Change the Encryption Secret dialog: fields for the current and the new secret, a button that generates one, the number of records of each kind, and a warning that the server is still running](/img/screenshots/console/change-secret.png)

It first checks that the current secret opens every stored value, and changes nothing if it does not. If the change is interrupted, run it again with the same two secrets to finish it.

### Check the Output

The command prints a line for each record it rewrote, and a count for each store:

```text
smtpServerPassword: Updated setting value
user123: updated
user456: updated
Updated 2/2 accounts
Gateway sendgrid: updated
Updated 1/1 SMTP gateways
OAuth2 App AAABhaBPHscAAAAI: updated
Updated 1/1 OAuth2 apps
Webhook route AAABkxEnOGIAAAAB: updated
Updated 1/1 webhook routes
Certificate entry domain:emailengine.example.com:privateKey: updated
Updated 1 TLS private keys
TLS entry manual: updated
Updated 1 stored TLS certificates
```

The counts are records rewritten and records that exist. A record without a secret, or one already encrypted with the new secret, is not counted, so `Updated 1/2 accounts` is not an error by itself.

A value that none of the given secrets could decrypt is reported like this, and left as it was:

```text
Could not process "imap.auth.pass" for user123. Check decryption secrets.
smtpServerPassword: Failed to process setting value
```

Run the command again with the missing secret in `--decrypt`. If you start EmailEngine without doing so, it treats these values as missing: the account cannot sign in until its credentials are entered again.

Since v2.100.0, [`emailengine doctor --check credentials`](/docs/configuration/cli#doctor) lists every value that the current secret does not open.

Run the command from the same EmailEngine version as the instance. Versions before v2.77.0 left some of the values, such as gateway passwords and TLS keys, under the old secret without reporting it.

### Rewriting Values Under the Current Key Derivation

Since v2.82.0, EmailEngine derives the encryption key from the secret with PBKDF2. Earlier versions used scrypt. Existing values stay as they are, and EmailEngine reads both. To convert all of them at once, stop EmailEngine and run `encrypt` with the current secret and no `--decrypt`:

```bash
emailengine encrypt \
  --dbs.redis="redis://127.0.0.1:6379/8" \
  --service.secret="current-secret"
```

This is needed before you move an instance to a host in [FIPS mode](/docs/deployment/fips-mode), where scrypt is not available.

:::warning[No return to a version before v2.82.0]
An earlier version does not recognize the new format and would use the encrypted value as the password. To go back to one, restore a Redis backup from before the upgrade.
:::

## Turning Encryption Off

This writes every secret back in cleartext, for example to move data to a test instance.

1. Stop EmailEngine
2. Run `encrypt` with the old secret, and an empty new one. `EENGINE_SECRET` must not be set, neither in the shell nor in a `.env` file:

   ```bash
   unset EENGINE_SECRET
   emailengine encrypt \
     --dbs.redis="redis://127.0.0.1:6379/8" \
     --service.secret="" \
     --decrypt="old-secret"
   ```

3. Remove the secret from the configuration of EmailEngine, and start it

In the [console](/docs/configuration/console), this is **Remove the secret**.

## What Gets Encrypted

| Stored in | Encrypted values |
|-----------|------------------|
| Accounts | IMAP and SMTP passwords, the CalDAV and CardDAV password, OAuth2 access and refresh tokens. Also the `webhooks`, `webhooksCustomHeaders`, and `proxy` fields, which can contain credentials |
| OAuth2 applications | Client secrets, service account keys, workload identity configurations, and the access token of an application-access app |
| SMTP gateways | Passwords |
| Webhook routes | Target URL and custom headers |
| Settings | Passwords of the SMTP server and the IMAP proxy, `serviceSecret`, the OpenAI API key, the key of the admin session cookie, and the TOTP seed. Also the values that can contain credentials: `webhooks`, `webhooksCustomHeaders`, `proxyUrl`, `httpProxyUrl`, `sentryDsn`, `authServer`, and `scriptEnv` |
| TLS certificates | Private keys of the certificates EmailEngine orders, generates, or was given in the admin interface, and the Let's Encrypt account key |

The URLs and headers are encrypted since v2.82.0, and `scriptEnv` since v2.84.2. A value stored by an earlier version stays in cleartext until it is saved again or `encrypt` rewrites it.

[Message export files](/docs/receiving/exporting), which are stored on disk, are encrypted with the same secret.

**Not encrypted** are account IDs, email addresses, server names, folder names, message flags, all other settings, the messages in the sending and webhook queues, and stored account logs. Access tokens are not stored at all, only their SHA-256 hashes. [Compliance and Data Handling](/docs/deployment/compliance#what-emailengine-stores) lists everything EmailEngine stores.

To protect the rest as well, encrypt the disk of the Redis server and its backups.

### How It Works

Each value is encrypted with AES-256-GCM and a random initialization vector. The key is derived from `EENGINE_SECRET` with PBKDF2-HMAC-SHA256, 600,000 iterations and a random 16-byte salt. EmailEngine does not check the length of the secret, so a short one is accepted and makes the encryption weak. Use 32 random bytes.

## Using Secret Management Systems

A secret manager only has to put the value into the environment, or into a file, before EmailEngine starts. Two examples of start scripts:

<Tabs>
<TabItem value="vault" label="HashiCorp Vault" default>

```bash
#!/bin/bash
set -euo pipefail

EENGINE_SECRET=$(vault kv get -field=encryption_key secret/emailengine)
export EENGINE_SECRET
exec emailengine
```

</TabItem>
<TabItem value="aws" label="AWS Secrets Manager">

```bash
#!/bin/bash
set -euo pipefail

EENGINE_SECRET=$(aws secretsmanager get-secret-value \
  --secret-id emailengine/encryption-key \
  --query SecretString \
  --output text)
export EENGINE_SECRET
exec emailengine
```

</TabItem>
</Tabs>

`set -e` stops the script if the secret cannot be read. Without it, EmailEngine would start without a secret and store new credentials in cleartext.

## See Also

- [CLI Reference](/docs/configuration/cli#encrypt-command) - The options of the `encrypt` command
- [Credential Encryption](/docs/configuration/environment-variables#credential-encryption-eengine_secret) - The `EENGINE_SECRET` variable
- [Redis Configuration](/docs/configuration/redis) - Backups and access control for the store with this data
- [FIPS Mode](/docs/deployment/fips-mode) - Running on a host that only allows FIPS-approved algorithms
- [Compliance and Data Handling](/docs/deployment/compliance) - What EmailEngine stores, encrypted and not
