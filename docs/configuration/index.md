---
title: Configuration Overview
description: How EmailEngine is configured - startup configuration from environment variables, arguments or a file, and runtime settings stored in Redis
sidebar_position: 1
---

# EmailEngine Configuration

EmailEngine has two kinds of configuration, and most of the time the question is which of the two a value belongs to:

| | Startup configuration | Runtime settings |
|---|---|---|
| **What** | Ports, worker counts, the Redis URL, the encryption secret, log level, TLS files | Webhooks, service URL, proxies, tracking, the built-in SMTP server and IMAP proxy, branding |
| **Set with** | [Environment variables](/docs/configuration/environment-variables), [command-line arguments](/docs/configuration/cli) or a [configuration file](/docs/configuration/cli#configuration-files) | The **Configuration** pages of the admin interface, the [Settings API](/docs/api/post-v-1-settings), or [`EENGINE_SETTINGS`](/docs/configuration/prepared-settings) |
| **Stored in** | The process environment | Redis |
| **Applies** | After a restart | At once, with a few exceptions that say so |
| **Reference** | [Environment Variables](/docs/configuration/environment-variables) | [Settings Reference](/docs/configuration/settings) |

Email accounts, [OAuth2 applications](/docs/accounts/oauth2-setup), [webhook routes](/docs/webhooks/webhook-routing), [gateways](/docs/sending/smtp-gateways) and [access tokens](/docs/api-reference/access-tokens) are not configuration in this sense. Each has API endpoints and admin pages of its own.

## Startup Configuration

A new instance needs a Redis database, an encryption secret and an address to listen on. The same configuration in each of the three forms:

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

<Tabs groupId="config-method">
<TabItem value="env" label="Environment Variables">

```bash
EENGINE_REDIS=redis://localhost:6379/8
EENGINE_SECRET=your-generated-secret
EENGINE_HOST=127.0.0.1
EENGINE_PORT=3000
EENGINE_LOG_LEVEL=info
```

Set them in the service manager or container definition, or in a [`.env` file](/docs/configuration/environment-variables#env-file). Appending `_FILE` to a name [reads the value from a file](/docs/configuration/environment-variables#loading-values-from-files), which is how mounted secrets are passed.

</TabItem>
<TabItem value="cli" label="Command-Line Arguments">

```bash
emailengine \
  --dbs.redis="redis://localhost:6379/8" \
  --service.secret="your-generated-secret" \
  --api.host="127.0.0.1" \
  --api.port=3000 \
  --log.level="info"
```

Arguments are visible to every user of the host in the process list, so pass the secret through the environment on a shared machine.

</TabItem>
<TabItem value="toml" label="Configuration File">

```toml
# /etc/emailengine/config.toml
[dbs]
redis = "redis://localhost:6379/8"

[service]
secret = "your-generated-secret"

[api]
host = "127.0.0.1"
port = 3000

[log]
level = "info"
```

```bash
emailengine --config=/etc/emailengine/config.toml
```

</TabItem>
</Tabs>

Generate the secret with `openssl rand -hex 32` and store it outside Redis. It encrypts every credential EmailEngine holds, and has to stay the same for the lifetime of the data; [Encryption](/docs/deployment/encryption) covers setting and changing it.

`127.0.0.1` is the default address. It is the right one when a [reverse proxy](/docs/deployment/nginx-proxy) on the same host is what the outside world reaches. `0.0.0.0` makes EmailEngine listen on every interface; the Docker image sets that itself.

### Find a Startup Variable

| Topic | Section |
|-------|---------|
| Host, port and reverse proxy handling | [Server and Connection](/docs/configuration/environment-variables#server--connection) |
| Redis URL, key prefix, certificate checks | [Redis variables](/docs/configuration/environment-variables#redis), [Redis Configuration](/docs/configuration/redis) |
| Size limits, timeouts and polling intervals | [Email Protocol Settings](/docs/configuration/environment-variables#email-protocol-settings) |
| Worker counts and queue concurrency | [Worker Threads](/docs/configuration/environment-variables#worker-threads), [Queue Management](/docs/configuration/environment-variables#queue-management) |
| Webhook timeout and egress policy | [Webhook Delivery](/docs/configuration/environment-variables#webhook-delivery) |
| Encryption secret, admin allowlist, API authentication | [Security and Access Control](/docs/configuration/environment-variables#security--access-control) |
| Certificates for the built-in listeners | [TLS Configuration](/docs/configuration/environment-variables#tls-configuration) |
| Sign-in through OpenID Connect or Okta | [Single Sign-On](/docs/configuration/environment-variables#single-sign-on-sso) |
| CORS, feature switches, update check | [Advanced Settings](/docs/configuration/environment-variables#advanced-settings) |
| Log level and Sentry | [Logging and Monitoring](/docs/configuration/environment-variables#logging--monitoring) |
| Settings, token, password and license at first start | [Prepared Configuration](/docs/configuration/environment-variables#prepared-configuration) |

## Runtime Settings

In the admin interface, open **Configuration** in the menu, pick the page (**General**, **Webhooks** and so on), change the value and click **Save changes**. Over the API, send the keys to change:

```bash
curl -X POST https://emailengine.example.com/v1/settings \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "webhooks": "https://your-app.com/webhook",
    "webhookEvents": ["messageNew", "messageSent"],
    "webhooksEnabled": true
  }'
```

```json
{
  "updated": ["webhooks", "webhookEvents", "webhooksEnabled"]
}
```

To have an instance start with its settings in place, put the same JSON in [`EENGINE_SETTINGS`](/docs/configuration/prepared-settings). A token, an admin password and a license key can be provisioned the same way.

## Configuration Precedence

When the same startup key is set in several places, the first of these wins:

1. **`EENGINE_*` environment variables**
2. **Command-line arguments**
3. **`APPCONF_*` environment variables**, a generic form for the other keys: `APPCONF_workers_imap=8` is `--workers.imap=8`. Underscores stand for the dots, so the `imap-proxy` keys, which contain a dash, cannot be set this way
4. **The configuration file** given with `--config` or the `NODE_CONFIG_PATH` environment variable
5. **Default values**, from the bundled `config/default.toml`

```bash
# config.toml contains port = 3000
EENGINE_PORT=5000 emailengine --config=/etc/emailengine/config.toml --api.port=4000
# Listens on 5000. Without the variable: 4000. Without the argument too: 3000
```

The configuration file and the command line can set any key; environment variables cover the keys in the [mapping table](/docs/configuration/environment-variables#environment-variable-to-cli-mapping).

Runtime settings are not part of this order: they are read from Redis. Environment variables reach them in three ways, and the reference pages say which one applies:

- **Seed.** Most variables with a matching setting, such as `EENGINE_API_PROXY` and `EENGINE_IMAP_PROXY_ENABLED`, write it only while it has never been saved. Afterwards the variable has no effect
- **Rewrite on every start.** The keys in `EENGINE_SETTINGS`. A change made elsewhere reverts at the next restart
- **Override.** A few limits and the HTTP proxy variables win over the setting for as long as they are set. See [Settings an Environment Variable Overrides](/docs/configuration/settings#settings-an-environment-variable-overrides)

## Check What Is in Effect

- **Startup configuration:** the first log line, `EmailEngine starting up`, records the version and the worker counts, and **System** > **Workers** in the admin interface shows the count and the variable behind each worker pool
- **Runtime settings:** [`GET /v1/settings`](/docs/api/get-v-1-settings) returns the keys named in the query, for example `?webhooks=true&webhooksEnabled=true`. On the settings pages, a field that `EENGINE_SETTINGS` or an environment variable controls is marked as such

EmailEngine stops at startup, with the reason in the log, when it cannot connect to Redis, when a `_FILE` path cannot be read, and when `EENGINE_SETTINGS`, a prepared token, password or license does not validate.

## See Also

- [Environment Variables](/docs/configuration/environment-variables) - Every startup variable and its command-line equivalent
- [Settings Reference](/docs/configuration/settings) - Every runtime setting, with its type and default
- [CLI Reference](/docs/configuration/cli) - Commands, arguments and TOML files
- [Prepared Settings](/docs/configuration/prepared-settings) - Provisioning an instance without manual setup
- [Deployment](/docs/deployment) - Docker, Kubernetes and systemd setups that use this configuration
