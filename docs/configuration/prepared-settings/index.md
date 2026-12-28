---
title: Prepared Settings
sidebar_position: 5
description: Provision runtime settings, an access token, a license key and the admin password at startup, without manual setup
---

# Prepared Settings

An EmailEngine instance can be started fully configured: runtime settings, an access token, a license key and the admin password can all be given at startup, so a container or an automated deployment needs no manual setup step.

## Overview

| Variable | Provisions | Written at startup |
|----------|------------|--------------------|
| `EENGINE_SETTINGS` | [Runtime settings](#settings), as a JSON object | Every time. A value changed through the API or the admin interface reverts at the next restart |
| `EENGINE_PREPARED_TOKEN` | An [exported access token](/docs/configuration/prepared-settings/tokens) | Only if the token is not stored yet |
| `EENGINE_PREPARED_LICENSE` | A [license key](/docs/configuration/prepared-settings/license) | Every time |
| `EENGINE_PREPARED_PASSWORD` | The admin password, as the hash [`emailengine password --hash`](/docs/configuration/reset-password) prints | Only when it differs from the stored hash, so a restart does not end the admin sessions (since v2.79.8; earlier releases rewrote it every time) |

Each can also be read from a file, by adding `_FILE` to the name (see [Loading values from files](/docs/configuration/environment-variables#loading-values-from-files)), or be given on the command line or in the configuration file under the keys `settings`, `preparedToken`, `preparedLicense` and `preparedPassword`.

A value that does not validate stops EmailEngine at startup, so a mistake fails the deployment instead of starting a half-configured instance.

## Settings {#settings}

`EENGINE_SETTINGS` takes the same keys and values as `POST /v1/settings`. The [Settings Reference](/docs/configuration/settings#runtime-settings-reference) lists them all.

:::note[OAuth2 applications are not settings]
Gmail, Outlook and Mail.ru credentials are configured as [OAuth2 applications](/docs/accounts/oauth2-setup), through the admin interface or `POST /v1/oauth2`. Legacy settings keys such as `gmailClientId` are dropped, with an error in the log that names them (since v2.79.1).
:::

### Configuration Methods

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

<Tabs groupId="config-method">
<TabItem value="env" label="Environment Variable">

Set the `EENGINE_SETTINGS` environment variable with a JSON string:

```bash
export EENGINE_SETTINGS='{"webhooks":"https://your-app.com/webhook","webhookEvents":["messageNew"],"webhooksEnabled":true}'
emailengine
```

</TabItem>
<TabItem value="cli" label="Command-Line">

Use the `--settings` flag:

```bash
emailengine --settings='{"webhooks":"https://your-app.com/webhook","webhookEvents":["messageNew"],"webhooksEnabled":true}'
```

</TabItem>
<TabItem value="docker" label="Docker">

```bash
docker run -d \
  -p 127.0.0.1:3000:3000 \
  -e EENGINE_REDIS="redis://redis-host:6379/8" \
  -e EENGINE_SETTINGS='{"webhooks":"https://your-app.com/webhook","webhookEvents":["messageNew"],"webhooksEnabled":true}' \
  postalsys/emailengine:v2
```

</TabItem>
<TabItem value="docker-compose" label="Docker Compose">

```yaml
services:
  emailengine:
    image: postalsys/emailengine:v2
    environment:
      EENGINE_SETTINGS: >
        {
          "webhooks": "https://your-app.com/webhook",
          "webhookEvents": [
            "messageNew",
            "messageDeleted",
            "messageSent",
            "messageDeliveryError"
          ],
          "webhooksEnabled": true,
          "serviceUrl": "https://emailengine.example.com"
        }
```

</TabItem>
</Tabs>

### Examples

**Webhooks:**
```bash
EENGINE_SETTINGS='{
  "serviceUrl": "https://emailengine.example.com",
  "webhooks": "https://your-app.com/webhook",
  "webhookEvents": ["messageNew", "messageSent", "messageDeliveryError"],
  "webhooksEnabled": true,
  "notifyTextSize": 65536
}'
```

All three webhook keys are needed. Nothing is delivered while `webhooksEnabled` is not set, and `webhookEvents` is an allowlist with no default; `["*"]` subscribes to every event.

**SMTP server and tracking:**
```bash
EENGINE_SETTINGS='{
  "smtpServerEnabled": true,
  "smtpServerPort": 2525,
  "smtpServerHost": "0.0.0.0",
  "smtpServerAuthEnabled": true,
  "trackClicks": true,
  "trackOpens": true
}'
```

### Validation

The JSON is parsed and validated against the settings schema (the same one `POST /v1/settings` uses) before EmailEngine connects to anything. Two outcomes are possible:

- **Invalid JSON or an invalid value** (a `webhooks` value that is not a URL, a string where a boolean is expected): EmailEngine logs a fatal `Invalid settings configuration provided` line and exits with status 1. The log entry carries the validation details, with secret values redacted.
- **Unknown keys** (a typo, or a key from an older release): the key is dropped, an error line `Ignoring unknown keys in the prepared settings` lists the dropped keys, and startup continues with the remaining settings.

Values are coerced the way the API coerces them, so `"notifyText": "true"` is accepted as a boolean.

### Updating Prepared Settings

Change `EENGINE_SETTINGS` and restart EmailEngine. A change made through the API or the admin interface applies at once, but lasts only until the next restart for a key that `EENGINE_SETTINGS` contains. The settings pages mark those fields as managed by `EENGINE_SETTINGS` (since v2.79.8).

Only the keys present in the variable are written. Removing a key does not clear its stored value; clear it through the API or the admin interface.

For a setting that has an [overriding environment variable](/docs/configuration/settings#settings-an-environment-variable-overrides), such as `queueKeepFailed` and `EENGINE_QUEUE_KEEP_FAILED`, the variable wins over the value `EENGINE_SETTINGS` stores.

## See Also

- [Prepared Access Tokens](/docs/configuration/prepared-settings/tokens) - Pre-configure API access tokens
- [Prepared License](/docs/configuration/prepared-settings/license) - Pre-configure license keys
- [Reset Password](/docs/configuration/reset-password) - Generating the hash for `EENGINE_PREPARED_PASSWORD`
- [Environment Variables](/docs/configuration/environment-variables) - The startup configuration, which prepared settings do not cover
- [Settings Reference](/docs/configuration/settings) - Every settings key, its type and default
