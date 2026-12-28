---
title: Logging
sidebar_position: 2
description: The EmailEngine log format, levels and redaction, finding the log of one API request, per-account logs, rotation, and shipping logs to Elasticsearch, Loki, Datadog or Splunk
keywords:
  - logging
  - pino
  - log levels
  - log rotation
  - elk stack
  - loki
  - log aggregation
---

# Logging

EmailEngine writes one stream of JSON log lines to standard output, through [Pino](https://github.com/pinojs/pino). It never opens a log file: whatever runs the process, such as systemd or Docker, stores and rotates the output.

Two records exist beside that stream:

- **[Per-account logs](#per-account-logs)**, a capped record of one account's connection activity, kept in Redis and downloadable from the account page or the API
- **[Error reports](#error-reporting-sentry)**, sent to a Sentry server when switched on

The default level is `trace`, which fills a disk quickly. Set `EENGINE_LOG_LEVEL=info` in production.

## Log Format {#json-log-format}

Every line is a JSON object with Pino's standard fields plus whatever the component logging it attached:

```text
{"level":30,"time":1697123456789,"pid":12345,"hostname":"server-01","tid":2,"component":"connection-client","account":"user123","cid":"ftjvvxgr","msg":"Connection established"}
{"level":50,"time":1697123458456,"pid":12345,"hostname":"server-01","tid":4,"msg":"Failed posting webhook","action":"webhook","event":"messageNew","account":"user123","err":{"type":"Error","message":"connect ECONNREFUSED 10.0.0.5:443","stack":"Error: connect ECONNREFUSED 10.0.0.5:443\n    at ..."}}
```

| Field | Meaning |
| ----- | ------- |
| `level` | Numeric Pino level (see the table below) |
| `time` | Unix timestamp in milliseconds |
| `pid`, `hostname` | Process ID and host name |
| `tid` | Worker thread ID. Absent on lines from the main thread |
| `msg` | The message text. Filter on this; it is stable enough to grep for |
| `account` | The account ID, on lines about a specific account |
| `err` | The error, serialized with `message` and `stack` |
| `component`, `action`, `event`, `cid` | Context added by the subsystem that logged the line |

### Log Levels

| Level | Value | Used for |
|-------|-------|----------|
| `fatal` | 60 | An uncaught exception or unhandled rejection. The process exits after logging it |
| `error` | 50 | Failed operations: a webhook that exhausted its retries, a connection that could not be established |
| `warn` | 40 | Conditions worth attention that did not fail an operation |
| `info` | 30 | State changes, such as connections opened and closed or workers started, and one line per HTTP request |
| `debug` | 20 | Details of individual operations |
| `trace` | 10 | Everything, including per-command detail |

### API Requests and Request IDs {#request-ids}

At `info` and below, every request to the API and the admin interface is logged when its response is sent (shortened here):

```json
{
  "level": 30,
  "time": 1798450253294,
  "component": "api",
  "req": {
    "id": "f9e989d9-85ff-4d1c-b64b-361050588431",
    "method": "get",
    "url": "/v1/account/user123",
    "query": { "quota": "true" },
    "headers": { "authorization": "[Redacted]", "user-agent": "node" },
    "remoteAddress": "127.0.0.1"
  },
  "res": { "statusCode": 200 },
  "responseTime": 4,
  "msg": "[response] get /v1/account/user123 200 (4ms)"
}
```

Since v2.97.0, every response carries the same ID in an `X-Request-Id` header, error responses included, and the lines the API worker logs for the request have it as `req.id`. To find out why a call failed, take the header from the failed response and look the ID up:

```bash
jq -c 'select(.req.id == "f9e989d9-85ff-4d1c-b64b-361050588431")' emailengine.log
```

Have your client log the header with every failed call. It is also readable from a browser when [CORS](/docs/configuration/environment-variables#cors-configuration) is enabled. EmailEngine always generates the ID itself; one sent with the request is not used.

## Configuration

### Setting the Log Level

`EENGINE_LOG_LEVEL` sets the minimum level written, and is read at startup:

```bash
EENGINE_LOG_LEVEL=info
```

Lower it to `debug` or `trace` for an investigation, and raise it again afterwards: both cost CPU and disk on every operation.

The same value can be given on the command line as `--log.level=info` or in the configuration file under `[log]`; the environment variable wins when more than one is set. Raw IMAP protocol logging is a separate switch, `EENGINE_LOG_RAW` (`--log.raw=true`), covered under [Environment variables](/docs/configuration/environment-variables#advanced-settings).

### Redaction

Credentials are replaced with `[Redacted]` before a line is written:

- The `Authorization` and `Cookie` request headers, and the `access_token` query argument
- The parts of an error that can carry submitted values: `err.rawPacket`, `err._original`, the `context.value` of each validation error detail, and, since v2.79.9, `err.input`, the text of a URL that did not parse

Account passwords and OAuth2 tokens are not logged. Message metadata, such as subjects and addresses, can appear at the `debug` and `trace` levels.

Raw protocol logging, `EENGINE_LOG_RAW`, records IMAP conversations byte for byte, message content included, so keep it off outside a debugging session. The client frames of the IMAP authentication exchange are withheld (such an entry carries `hidden: true` and a placeholder), and the secrets in OAuth2 token exchanges are shortened to a fingerprint. Before v2.84.2, raw logging wrote those OAuth2 secrets in full.

Since v2.91.0, `EENGINE_LOG_REDACT_HEADERS` adds request headers of your own to the redaction list, for example a shared-secret header that a WAF or proxy in front of EmailEngine requires:

```bash
EENGINE_LOG_REDACT_HEADERS="X-Proxy-Secret,X-Api-Gateway-Key" emailengine
```

The value is a comma-separated list of header names, matched case-insensitively. An entry that is not a valid header name, such as one written as `Name: value`, stops EmailEngine at startup; the error names the entry's position, never its text.

### Reading the Log in a Terminal

Pipe the stream through `pino-pretty`:

```bash
npm install -g pino-pretty

emailengine | pino-pretty --translateTime "yyyy-mm-dd HH:MM:ss"
```

```text
[2026-12-28 14:23:45] INFO (12345 on server-01): Connection established
    account: "user123"
[2026-12-28 14:23:47] ERROR (12345 on server-01): Failed posting webhook
    account: "user123"
    err: {
      "type": "Error",
      "message": "connect ECONNREFUSED 10.0.0.5:443"
    }
```

Use it for reading only, and ship the JSON itself to your log platform: the structured fields are what make the logs searchable there.

## Per-Account Logs

EmailEngine can keep a separate record of one account's activity. This is the log to reach for when one mailbox misbehaves, and it works at any process log level.

![Logging configuration page](/img/screenshots/logging-config.png)
*Configuration > Logging, with the account log settings and the Sentry error reporting controls*

| Setting | UI label | Default | Purpose |
|---------|----------|---------|---------|
| `logs.all` | Enable logging for all accounts | `false` | Collect logs for every account. Without it, each account is switched on individually. Changing it requires a restart |
| `logs.maxLogLines` | Log storage limit (per account) | `10000` | Entries retained per account, oldest dropped first. `0` stores nothing |

Both are on **Configuration** > **Logging**, and are the `all` and `maxLogLines` keys of the [`logs` setting](/docs/configuration/settings#service). Switch the log on for one account with the account's own `logs` flag, a boolean:

```bash
curl -X PUT "https://emailengine.example.com/v1/account/user123" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"logs": true}'
```

Retrieve the log with `GET /v1/logs/{account}`. The response is a `text/plain` download named `logs.<account>.txt`, one JSON object per line; an account ID that does not exist answers 404:

```bash
curl "https://emailengine.example.com/v1/logs/user123" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -o user123.log
```

```text
{"level":"info","t":1697123456789,"cid":"ftjvvxgr","msg":"Connection established"}
{"level":"debug","t":1697123456912,"cid":"ftjvvxgr","src":"c","msg":"A3 SELECT INBOX"}
```

An account with nothing recorded returns the single line `No logs found for user123`.

What the log contains is every line the account's connection client wrote to the main log, whichever backend the account uses: for IMAP accounts that includes the IMAP conversation as ImapFlow logs it, for Gmail API and MS Graph accounts the API calls and their outcomes, and for any account that sends over SMTP the SMTP transactions of its submissions. The `level` is the level name rather than Pino's number, `t` is the timestamp and `cid` the connection ID; lines from the IMAP conversation also carry `src` (`c` for the client, `s` for the server) and `lo`, a per-connection sequence number.

Clear the stored log with `DELETE /v1/logs/{account}` (since v2.86.0). It answers `{"deleted": true}` when there was something to remove, and logging carries on if it is still enabled for the account or the instance:

```bash
curl -X DELETE "https://emailengine.example.com/v1/logs/user123" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN"
```

The account's page in the admin UI offers the same download, and a control to clear the stored log. Since v2.79.7 both are offered only while the account has entries; before that, downloading an empty log produced the single-line notice above.

:::warning[These logs live in Redis]
Every retained entry consumes RAM on the Redis instance, and `logs.all` multiplies that by your account count. Switch logging on for the one account you are investigating and turn it back off afterwards. The record is kept as a Redis list under the account's key, so deleting the account deletes its log.
:::

## Error Reporting (Sentry)

EmailEngine can send unhandled errors to a [Sentry](https://sentry.io/) server: crashes caught by the process-wide handlers, and logged `TypeError` and `RangeError` errors that are not network failures. The **Error reporting** card on **Configuration** > **Logging** (`/admin/config/logging`) holds two settings, applied within a minute and without a restart:

| Setting | UI label | Purpose |
|---------|----------|---------|
| `sentryEnabled` | Report unhandled errors to Sentry | Turns reporting on |
| `sentryDsn` | Sentry DSN | Where reports go. Empty sends them to `sentry.emailengine.dev`, the Sentry instance run by the EmailEngine developers; set your own DSN to keep reports in-house |

Which configuration applies, first match wins:

1. **A license that requires error reports** (the Developer plan). Reports always go to the EmailEngine developers' Sentry, with email addresses, hostnames, subjects and message content removed. The settings and `SENTRY_DSN` are ignored, and the page says so
2. **The `SENTRY_DSN` environment variable**. It pins the DSN and the settings are ignored. See [Environment variables](/docs/configuration/environment-variables#logging--monitoring)
3. **The two settings above**

A trial license switches `sentryEnabled` on when it is activated, as long as the setting has never been saved, so that problems on evaluation instances reach the developers. Activating a full license switches that default off again; saving the setting yourself makes your choice permanent.

## Log Rotation

The supervisor that captures standard output rotates it.

### systemd

The [shipped unit file](/docs/deployment/systemd) leaves stdout to journald, which handles retention through `journald.conf` (`SystemMaxUse`, `MaxRetentionSec`). Read the log with:

```bash
journalctl -u emailengine -f
journalctl -u emailengine -o cat | jq 'select(.level >= 50)'
```

If you redirect stdout to a file instead, rotate it with `copytruncate`, because EmailEngine has no signal to reopen a log file:

**/etc/logrotate.d/emailengine:**

```text
/var/log/emailengine/*.log {
    daily
    rotate 7
    compress
    delaycompress
    missingok
    notifempty
    copytruncate
}
```

### Docker

Limit the container log with the logging driver options:

```yaml
services:
  emailengine:
    image: postalsys/emailengine:latest
    logging:
      driver: "json-file"
      options:
        max-size: "10m"
        max-file: "3"
```

### PM2

```bash
pm2 install pm2-logrotate
pm2 set pm2-logrotate:max_size 100M
pm2 set pm2-logrotate:retain 7
pm2 set pm2-logrotate:compress true
```

## Log Aggregation

Every platform below reads the same NDJSON stream. The examples assume stdout has been captured to `/var/log/emailengine/*.log`; adjust the input for journald or Docker as your platform documents.

### Elasticsearch and Kibana {#elk-stack-elasticsearch-logstash-kibana}

**filebeat.yml:**

```yaml
filebeat.inputs:
  - type: filestream
    id: emailengine
    paths:
      - /var/log/emailengine/*.log
    parsers:
      - ndjson:
          target: ""
          add_error_key: true
          overwrite_keys: true
    fields:
      service: emailengine
      environment: production
    fields_under_root: true

output.elasticsearch:
  hosts: ["elasticsearch:9200"]
```

Useful Kibana queries once the fields are indexed:

```text
level:50 AND service:emailengine
msg:"Failed posting webhook"
msg:"Notification queue entry failed"
account:"user123" AND level >= 40
```

### Grafana Loki

Promtail, the older log shipper of Loki, reached its end of life in March 2026. Use [Grafana Alloy](https://grafana.com/docs/alloy/latest/) instead.

**config.alloy:**

```text
loki.source.file "emailengine" {
  targets    = [{__path__ = "/var/log/emailengine/*.log", job = "emailengine"}]
  forward_to = [loki.process.emailengine.receiver]

  file_match {
    enabled = true
  }
}

loki.process "emailengine" {
  forward_to = [loki.write.default.receiver]

  stage.json {
    expressions = {level = "level", time = "time"}
  }

  stage.labels {
    values = {level = ""}
  }

  stage.timestamp {
    source = "time"
    format = "UnixMs"
  }
}

loki.write "default" {
  endpoint {
    url = "http://loki:3100/loki/api/v1/push"
  }
}
```

Keep `account` out of the labels: a label per account is a stream per account, which is the cardinality Loki warns about. Filter on it with `json` at query time instead:

```logql
{job="emailengine", level="50"}
{job="emailengine"} | json | account="user123"
rate({job="emailengine", level="50"} [1m])
{job="emailengine"} |= "Failed posting webhook"
```

### Datadog

Point the Datadog Agent at the container or the log file:

```yaml
services:
  emailengine:
    image: postalsys/emailengine:latest
    labels:
      com.datadoghq.ad.logs: '[{"source": "emailengine", "service": "emailengine"}]'
```

### Splunk

**inputs.conf** for the Universal Forwarder:

```ini
[monitor:///var/log/emailengine/*.log]
disabled = false
index = emailengine
sourcetype = _json
```

For the HTTP Event Collector, put a log shipper such as [Vector](https://vector.dev/) or [Fluent Bit](https://fluentbit.io/) between EmailEngine and Splunk. Both read NDJSON, buffer to disk and retry.

## Querying the Log

With the output captured to a file, `jq` answers most questions:

```bash
# Everything about one account
jq -c 'select(.account == "user123")' emailengine.log

# Webhook deliveries given up on after the last attempt
jq -c 'select(.msg == "Notification queue entry failed" and .level == 50) | {time, account, event, err: .err.message}' emailengine.log

# The most frequent errors
jq -r 'select(.level >= 50) | .err.message // .msg' emailengine.log | sort | uniq -c | sort -rn | head -20

# The accounts that produce errors
jq -r 'select(.level >= 50 and .account) | .account' emailengine.log | sort | uniq -c | sort -rn

# Errors per hour
jq -r 'select(.level >= 50) | .time / 1000 | strftime("%Y-%m-%dT%H:00")' emailengine.log | sort | uniq -c
```

For alerts, match on the message rather than on the level alone. `Notification queue entry failed` at level `error`, for example, is written only when a webhook has used its last attempt, so it means a receiver missed an event.

## See Also

- [Monitoring](/docs/advanced/monitoring) - Metrics and health checks alongside the log stream
- [Account troubleshooting](/docs/accounts/troubleshooting) - Reading a per-account log to diagnose a connection
- [Environment variables](/docs/configuration/environment-variables#logging--monitoring) - Log level, raw protocol logging, header redaction and Sentry
- [Compliance](/docs/deployment/compliance) - What the logs retain, and for how long
- [SystemD deployment](/docs/deployment/systemd) - Where stdout goes under the shipped unit file
