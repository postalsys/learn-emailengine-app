---
title: Reset the Admin Password
sidebar_label: Reset Password
description: Reset the EmailEngine admin password from the command line, including recovery when 2FA or a passkey is lost
sidebar_position: 11
---

# Reset the Admin Password

If the admin password has been lost, or you are setting one during an automated deployment, set it with the `password` command. It writes directly to Redis, so EmailEngine does not need to be running.

```bash
emailengine password -p secretvalue --dbs.redis="redis://127.0.0.1:6379/8"
```

The command prints the password it stored, without a trailing newline:

```text
secretvalue
```

The [terminal console](/docs/configuration/console) (since v2.100.0, on Windows since v2.100.1) does the same with **Reset admin password**:

![The Reset the Admin Password dialog, with fields for the new password and a list of what else the reset does](/img/screenshots/console/reset-password.png)

The password is hashed with PBKDF2-SHA256 (600,000 iterations) before it is written; the plaintext is never stored.

## Options

| Option | Effect |
|--------|--------|
| `-p`, `--password` | The password to set. Must be at least 8 characters, otherwise the command exits with `Password must be at least 8 characters` |
| `--hash`, `-r` | Print the PBKDF2 hash, base64url-encoded, instead of the plaintext password. This is the value [`EENGINE_PREPARED_PASSWORD`](/docs/configuration/environment-variables#prepared-configuration) expects. The password is still written to Redis, so point the command at a scratch database if you only want the hash |
| `--disable-2fa` | [Turn off two-factor authentication](#recovering-from-a-lost-second-factor) and keep the password. Since v2.100.0 |
| `--end-sessions` | End every admin session and keep the password, the second factor and the passkeys. Since v2.100.0 |
| `--dbs.redis` | The Redis URL of the instance to update. Required unless the environment already provides it |

Omit `-p` and a random password (32 hexadecimal characters) is generated and printed. That is the usual choice when you only need to regain access and will change the password again from the interface.

With `--hash` the output looks like this (it decodes to a string starting with `$pbkdf2-sha256$`):

```text
JHBia2RmMi1zaGEyNTYkaT02MDAwMDAkdEFDUkVCaUJjT1lHTUJQdGpVaUZMUSRNRG1PS01LZHU2VzRqWDI3RkVSTGZ1d0s5U2VOSVJhMWd6Nm1xa1ozL3FN
```

Set it as `EENGINE_PREPARED_PASSWORD` and EmailEngine compares it with the stored hash at every startup and writes it whenever the two differ, so the password stays what the deployment says it is even after someone changes it in the interface. A hash that already matches is left alone: since v2.79.8 a restart with an unchanged `EENGINE_PREPARED_PASSWORD` keeps every admin session, where earlier releases rewrote the hash on every boot and logged every admin out. A value that does not decode to a `$pbkdf2` hash is fatal at startup (`Invalid password hash provided`, exit status 1).

:::info[Run it from anywhere with Redis access]
The `emailengine` binary only needs to reach the Redis server, so you can run this from the EmailEngine host or from your own machine. Point `--dbs.redis` at the Redis database that instance uses. On a Docker installation, run it inside the container, which already has the right Redis URL: `docker compose exec emailengine node bin/emailengine.js password`.
:::

## Recovering From a Lost Second Factor

If you still know the password, turn off only the second factor (since v2.100.0). The passkeys and the open sessions stay:

```bash
emailengine password --disable-2fa --dbs.redis="redis://127.0.0.1:6379/8"
```

Resetting the password clears the second factor as well:

- Two-factor authentication is turned off
- Every registered passkey for the account is deleted
- Every admin session is ended, so anyone signed in has to sign in again

All three happen unconditionally, even when you already know the password. If you only want to rotate the password and keep 2FA, change it from the admin interface instead.

If somebody else might be signed in, `emailengine password --end-sessions` signs everybody out and changes nothing else. Whoever knows the password can sign in again, so reset it if it might be known.

The account name is left as it was, defaulting to `admin` if none was set.

## See Also

- [CLI Reference](/docs/configuration/cli#password-management) - Every command-line option, including `password`
- [Prepared Settings](/docs/configuration/prepared-settings) - Provisioning an instance with a password already set
- [Environment Variables](/docs/configuration/environment-variables#prepared-configuration) - `EENGINE_PREPARED_PASSWORD` next to the other prepared values
- [Admin Authentication](/docs/deployment/admin-authentication) - Two-factor authentication, passkeys and single sign-on
