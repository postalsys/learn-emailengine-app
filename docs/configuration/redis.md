---
title: Redis Configuration
description: The Redis connection URL, the server settings EmailEngine requires, memory sizing, backups, and managed Redis services
sidebar_position: 4
---

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

# Redis Configuration

Redis is EmailEngine's only database: accounts, credentials, mailbox indexes, settings and job queues all live there. That makes it different from a Redis used as a cache, and four things matter:

- **`maxmemory-policy noeviction`**, so Redis never deletes data to make room
- **Persistence**, with RDB snapshots, so a Redis restart does not lose the instance
- **Memory** of 1-2 MiB per account, provisioned twice over
- **A short network path**, on the same host or in the same availability zone

## Connecting EmailEngine to Redis

### Connection String Format

Set the URL in the `EENGINE_REDIS` environment variable or the `--dbs.redis` argument:

```text
redis://[[username]:password@]host[:port][/database]
```

```bash
# Local Redis, database 8
EENGINE_REDIS="redis://localhost:6379/8"

# A password and no username
EENGINE_REDIS="redis://:mypassword@redis.example.com:6379/8"

# Username and password (Redis 6 and newer)
EENGINE_REDIS="redis://emailengine:mypassword@redis.example.com:6379/8"

# TLS
EENGINE_REDIS="rediss://:mypassword@redis.example.com:6380/8"
```

Percent-encode characters that have a meaning in a URL, such as `/`, `#`, `@` and `%`, when they are part of the password.

Database 8 is the default only when no URL is given at all. A URL without a database number selects database 0, so use the same number everywhere the instance's URL appears, the [CLI](/docs/configuration/cli) included.

The URL names a single host; Redis Sentinel and Redis Cluster addresses are not supported. A username is passed to Redis only when it is not `default` (add `?allowUsernameInURI=true` to force it through).

### Deployment Examples

<Tabs groupId="deployment-platform">
<TabItem value="docker" label="Docker Compose">

```yaml
services:
  redis:
    image: redis:7-alpine
    command: redis-server --save 900 1 --save 300 10 --save 60 10000 --maxmemory-policy noeviction --tcp-keepalive 300
    volumes:
      - redis-data:/data
    restart: unless-stopped

  emailengine:
    image: postalsys/emailengine:v2
    environment:
      - EENGINE_REDIS=redis://redis:6379/8
      - EENGINE_SECRET=${EENGINE_SECRET}
    ports:
      - "127.0.0.1:3000:3000"
    depends_on:
      - redis
    restart: unless-stopped

volumes:
  redis-data:
```

</TabItem>
<TabItem value="kubernetes" label="Kubernetes">

```yaml
apiVersion: v1
kind: ConfigMap
metadata:
  name: emailengine-config
data:
  EENGINE_REDIS: "redis://redis-service:6379/8"
---
apiVersion: apps/v1
kind: Deployment
metadata:
  name: emailengine
spec:
  replicas: 1
  selector:
    matchLabels:
      app: emailengine
  template:
    metadata:
      labels:
        app: emailengine
    spec:
      containers:
      - name: emailengine
        image: postalsys/emailengine:v2
        envFrom:
        - configMapRef:
            name: emailengine-config
        ports:
        - containerPort: 3000
```

</TabItem>
</Tabs>

### Connection Options

A few options can be passed as query parameters:

```bash
# Specify IPv4 or IPv6
EENGINE_REDIS="redis://redis.example.com:6379/8?family=4"  # Force IPv4
EENGINE_REDIS="redis://redis.example.com:6379/8?family=6"  # Force IPv6

# Password and database as parameters instead of URL parts
EENGINE_REDIS="redis://redis.example.com:6379?password=secret&db=8"
```

`family`, `password`, `db` and `allowUsernameInURI` are the recognized parameters; anything else in the query string is ignored.

Some managed services, the Heroku Redis add-on among them, present a TLS certificate that no CA signed. For those, set `EENGINE_REDIS_TLS_REJECT_UNAUTHORIZED=false`, which turns certificate verification off for a `rediss://` Redis connection only and leaves every other TLS connection verified. Since v2.88.0; before that, the Heroku manifest set `NODE_TLS_REJECT_UNAUTHORIZED=0`, which switched certificate checks off for every outbound connection of the instance.

```bash
EENGINE_REDIS="rediss://:mypassword@redis.example.com:6380/8"
EENGINE_REDIS_TLS_REJECT_UNAUTHORIZED=false
```

## Required Redis Configuration

EmailEngine requires specific Redis settings to function correctly.

### Redis Version

Use Redis 6.2 or newer, or Valkey 8 or newer, which some distributions package instead of Redis. The queue library EmailEngine is built on (BullMQ) refuses to start against a server older than 5.0 and prints a warning on anything below 6.2. Username-based ACLs in the connection URL need Redis 6.0 or newer.

### Memory Eviction Policy (Required)

EmailEngine requires that all keys remain in memory. Set the eviction policy to `noeviction`:

```ini
maxmemory-policy noeviction
```

**Why this matters:** Every other policy lets Redis delete keys when it runs out of memory, and any key can be an account, a credential or a mailbox index. An evicted index makes messages that were already synced look new, so their webhooks are sent again.

**Verification:**
```bash
redis-cli CONFIG GET maxmemory-policy
```

**Set at runtime:**
```bash
redis-cli CONFIG SET maxmemory-policy noeviction
```

`noeviction` is the only supported policy. The dashboard shows an "Unsafe Redis eviction policy" banner when any other `maxmemory-policy` is configured (danger-level when `maxmemory` is set, warning-level when it is not), and a "Redis eviction detected" danger banner with the evicted key count once Redis has actually evicted keys. The same count is exported as `redis_evicted_keys_total` on the metrics endpoint.

With `noeviction`, a Redis that reaches its `maxmemory` limit refuses every write, and syncing, sending and webhook delivery stop until memory is freed. The dashboard warns ahead of that with a "Redis is close to its memory limit" banner, from 80% of `maxmemory` and in red from 95% (since v2.86.0).

### Persistence Configuration (Recommended)

Enable persistence to prevent data loss on Redis restarts.

<Tabs groupId="redis-persistence">
<TabItem value="rdb" label="RDB Snapshots (Recommended)">

```ini
# Save after 1 change in 15 minutes
save 900 1

# Save after 10 changes in 5 minutes
save 300 10

# Save after 10000 changes in 1 minute
save 60 10000
```

**Why recommended:** RDB creates periodic snapshots with minimal performance impact. Best for EmailEngine's write-heavy workload.

**Verification:**
```bash
redis-cli CONFIG GET save
```

</TabItem>
<TabItem value="aof" label="Append-Only File (Use with Caution)">

```ini
appendonly yes
appendfsync everysec
```

:::danger[AOF and EmailEngine's write pattern]
An initial sync writes one index entry per message, so a large mailbox produces a burst of small writes. With AOF every one of them is appended to disk, and the rewrite that periodically compacts the log competes with the same burst.

What that costs depends entirely on the storage underneath. On a slow disk it shows up as Redis latency, a growing AOF, and a sync that never seems to finish; on fast local NVMe it may not be noticeable at all. The failure is gradual rather than sudden, which is what makes it worth deciding deliberately.

The [official docker-compose.yml](/docs/installation/docker) uses RDB snapshots and no AOF, and that is the configuration this page recommends. If you turn AOF on, watch `latency_percentiles_usec` for write commands and the AOF rewrite duration in `INFO persistence` under a real initial sync before calling it good.
:::

**Verification:**
```bash
redis-cli CONFIG GET appendonly
redis-cli CONFIG GET appendfsync
redis-cli INFO persistence | grep aof_rewrite_in_progress
```

</TabItem>
</Tabs>

Running both modes at once adds the cost of each. It is not needed for EmailEngine.

### TCP Keep-Alive (Recommended)

Configure TCP keep-alive on long-lived connections:

```ini
tcp-keepalive 300
```

**Why this matters:** Every EmailEngine thread keeps its Redis connections open for the life of the process, and the queue workers hold blocking connections that can sit idle between jobs. Without keep-alive, a NAT device or load balancer between EmailEngine and Redis may drop an idle connection without either side noticing until the next command fails. Redis 3.2 and later default to `tcp-keepalive 300` already; the setting only needs attention on an older server or one that has overridden it.

## Redis Configuration File Example

A `redis.conf` with the settings from this page:

```ini
# Listen on this host only. For a Redis on another machine, bind to its private address
# and set a password with requirepass
bind 127.0.0.1

# Port
port 6379

# Memory limit (adjust based on your needs)
maxmemory 2gb

# Eviction policy - REQUIRED for EmailEngine
maxmemory-policy noeviction

# Persistence - RDB snapshots (RECOMMENDED)
save 900 1
save 300 10
save 60 10000

# Persistence - AOF (NOT RECOMMENDED for EmailEngine)
appendonly no

# TCP keep-alive
tcp-keepalive 300

# Log level
loglevel notice

# Log file
logfile /var/log/redis/redis.log

# Working directory
dir /var/lib/redis
```

**Start Redis with config file:**
```bash
redis-server /etc/redis/redis.conf
```

## Verifying Connection

### Test Redis Directly

```bash
# Test connectivity
redis-cli -h localhost -p 6379 ping
# Expected: PONG
```

### Check EmailEngine Logs

EmailEngine uses JSON logging (pino). Log levels: `60`=FATAL, `50`=ERROR, `40`=WARN, `30`=INFO, `20`=DEBUG, `10`=TRACE.

**Successful connection:**
```text
{"level":30,"time":1762176419767,"pid":93728,"msg":"EmailEngine starting up","version":"2.99.0"}
{"level":30,"time":1762176421071,"pid":93728,"msg":"Started API server thread","port":3000,"host":"127.0.0.1","maxSize":5242880,"maxBodySize":52428800,"version":"2.99.0"}
```

There is no "Redis connected" message. If "Started API server thread" appears (at info level), the API worker has its Redis connection.

**Connection failure:** a refused connection, a timeout, a wrong password (`NOAUTH` or `WRONGPASS`), or a `MISCONF` reply before the first successful connection is fatal. EmailEngine prints a boxed message on stderr with the password masked and exits with status 1:

```text
=========================================================================================
Failed to establish connection to Redis using "redis://127.0.0.1:16379"
Can not connect to the database. Redis might not be running. Are you using correct hostname and port values?

To run EmailEngine provide valid Redis configuration
  $ emailengine --dbs.redis="redis://username:password@1.2.3.4:6379/0"
=========================================================================================
```

Other errors before the first connection (an unresolvable hostname, for example) end the same way when EmailEngine runs in a terminal; run as a service, they are logged at warning level while the client keeps retrying. The retry cadence is visible at trace level as `Connection retry` entries, with the delay doubling from 1 second up to 15 seconds between attempts.

After a connection has been established, a dropped connection is not fatal: the client reconnects on its own, logging `Redis connection error` at warning level in the meantime. Once Redis is back, the account workers restart to read their state afresh, so every account goes through a reconnect.

## Data Stored in Redis

Redis is EmailEngine's only database. It holds:

- Account records, credentials (encrypted when `EENGINE_SECRET` is set) and connection state
- The message index for each account: one small entry per message, plus mailbox listings
- For accounts that sync [calendars, contacts or tasks](/docs/calendars-contacts), a thin index of item IDs and versions used to detect changes; the items themselves are read from the provider. The `pimIndexLimit` setting caps it per account
- Settings, OAuth2 applications, access token hashes and admin sessions
- The BullMQ queues: webhook deliveries, the outbox, and export jobs
- Per-account logs, when enabled

The message index dominates, which is where the 1-2 MiB per account planning figure comes from; see [Performance tuning](/docs/advanced/performance-tuning) for what drives it. Message bodies and attachments are not stored: they are fetched from the mail server on request.

**Check memory usage:**
```bash
redis-cli INFO memory | grep used_memory_human
```

## Capacity Planning

### Memory Sizing

Allocate **1-2 MiB of RAM per account** and provision **twice the calculated baseline** to accommodate:
- Copy-on-write memory during RDB snapshots
- Webhook and outbox queue bursts
- Keep usage below **80%** of provisioned memory

**Example:**

| Accounts | Base RAM | Provision | Target Usage |
|----------|----------|-----------|--------------|
| 100 | 100-200 MiB | 400 MiB | < 320 MiB |
| 1,000 | 1-2 GiB | 4 GiB | < 3.2 GiB |
| 10,000 | 10-20 GiB | 40 GiB | < 32 GiB |

### Network Latency

Deploy Redis and EmailEngine in the same availability zone. Target RTT < 5ms (ideally < 1ms).

**Measure latency:**
```bash
redis-cli --latency --raw -h redis.example.com
```

### Backups

Back up `dump.rdb` regularly:

```bash
#!/bin/bash
set -euo pipefail
BACKUP_DIR="/backup/redis"
DATE=$(date +%Y%m%d_%H%M%S)

# Remember the previous save so we can tell when this one finished
PREV=$(redis-cli LASTSAVE)
redis-cli BGSAVE
while [ "$(redis-cli LASTSAVE)" = "$PREV" ]; do sleep 1; done

cp /var/lib/redis/dump.rdb "$BACKUP_DIR/dump-$DATE.rdb"
find "$BACKUP_DIR" -name "dump-*.rdb" -mtime +7 -delete
```

A restored backup needs the same `EENGINE_SECRET`. To move accounts and settings to an instance with another secret, use an [export file](/docs/deployment/moving-servers) (since v2.100.0).

## Performance Tuning

### Write Pattern

EmailEngine writes one small index entry per message, so the load is dominated by initial syncs: a mailbox with 100,000 messages is 100,000 writes, and several accounts syncing at once multiply that. Steady-state traffic afterwards is a fraction of it.

This is why [persistence choice matters](#persistence-configuration-recommended) here more than it would for a cache, and why RDB snapshots are the recommended setting. Snapshot cost is proportional to dataset size and paid periodically; AOF cost is proportional to write count and paid continuously.

### Memory Management

**Monitor fragmentation:**
```bash
redis-cli INFO memory | grep mem_fragmentation_ratio
```

Target: 1.0-1.5. If > 1.5, restart Redis to defragment:
```bash
redis-cli SHUTDOWN SAVE && redis-server /etc/redis/redis.conf
```

### Connection Health

Every EmailEngine thread (the main process, each IMAP worker, the API, webhook and submission workers) opens its own Redis connections, and the queue workers add blocking connections on top, so a single instance normally shows a few dozen clients. The count grows with `EENGINE_WORKERS`; it should be stable over time.

```bash
redis-cli CLIENT LIST | wc -l
```

The same number is exported as `redis_connected_clients` on the metrics endpoint.

## Managed Redis Services

### Compatibility Matrix

| Service | Status | Notes |
|---------|--------|-------|
| **Upstash Redis** | Supported with constraints | Per-request size and daily command quotas depend on the plan; an initial sync or a large outbox message can hit them. Deploy in the same region as EmailEngine |
| **Amazon ElastiCache** | Supported with a replica | Cluster mode disabled, at least one replica and Multi-AZ automatic failover. A single node starts empty when AWS replaces it, and the dashboard flags a primary with no replica. Cluster mode and the durability option are not supported |
| **Amazon MemoryDB** | Not supported | Always runs in cluster mode: `SELECT` is refused and the job queues fail with `CROSSSLOT` errors. The dashboard shows the Redis Cluster warning |
| **Azure Cache for Redis** | Supported, being retired | Microsoft shuts it down on 30 September 2028, and new customers cannot create one. For an existing cache, see [Azure](#service-specific-configuration) |
| **Azure Managed Redis** | Not tested | The successor of Azure Cache for Redis. EmailEngine can only work with its non-clustered policy, see [Azure](#service-specific-configuration) |
| **Google Cloud Memorystore** | Supported | Use Standard tier with replication for high availability |
| **Redis Cloud** | Supported | Native Redis service; ensure persistence and eviction policy are configured |
| **Memurai** | Experimental | Passes basic tests on Windows; no long-term performance data. The free edition is not licensed for production and stops after 10 days |
| **Dragonfly** | Experimental | Recognized on the dashboard; validate against production workloads before relying on it |
| **KeyDB** | Experimental | Multi-threaded fork of Redis; monitor replication lag and memory stability |

EmailEngine reads `INFO` at startup and on the dashboard to recognize these backends, and names the one it found next to the Redis version on the dashboard.

**Unsupported:** Redis Cluster. EmailEngine detects `cluster_enabled` and shows a danger-level dashboard warning. Use a single Redis primary with persistence enabled; a replica for failover is fine as long as EmailEngine is given one stable address to connect to.

### Service-Specific Configuration

<Tabs groupId="redis-service">
<TabItem value="upstash" label="Upstash Redis">

```bash
# Upstash connection string format
EENGINE_REDIS="rediss://:YOUR_PASSWORD@YOUR_ENDPOINT.upstash.io:6379"
```

**Limitations:**
- Upstash caps the size of a single request and the number of commands per day by plan; check the current limits against the outbox message sizes and account counts you expect. A free-tier quota is not enough for a production instance
- Requires same-region deployment to minimize latency

</TabItem>
<TabItem value="elasticache" label="Amazon ElastiCache">

Use a Valkey or Redis OSS replication group with **cluster mode disabled**, at least one replica and **Multi-AZ automatic failover** enabled, and connect EmailEngine to the primary endpoint:

```bash
EENGINE_REDIS="redis://your-group.xxxxxx.ng.0001.euc1.cache.amazonaws.com:6379/8"
```

- Set `maxmemory-policy` to `noeviction` in the parameter group
- Keep automatic backups on for disaster recovery. They are off by default when a cluster is created through the API, the CLI or CloudFormation

:::danger[A single node loses everything when it is replaced]
An ElastiCache node with no replica does not reload its snapshot when AWS replaces it after a failure or during maintenance. The new node starts empty, and EmailEngine loses every account until a backup is restored by hand, after which everything written since that backup is gone. From EmailEngine 2.90.1 the dashboard shows a danger-level warning when the ElastiCache primary has no connected replica; earlier versions warn about every ElastiCache setup.
:::

Cluster mode is not supported, and the ElastiCache durability option is only available with cluster mode enabled, so it cannot be used either. Amazon MemoryDB always runs in cluster mode and is not supported for the same reason.

</TabItem>
<TabItem value="azure" label="Azure">

For an existing **Azure Cache for Redis**:

```bash
# Azure Redis connection string
EENGINE_REDIS="rediss://:YOUR_ACCESS_KEY@your-cache.redis.cache.windows.net:6380"
```

**Configuration:**
- Pick a tier that offers data persistence and enable it (RDB is the recommended mode, see above)
- Set eviction policy to `noeviction`
- Enable TLS (port 6380)
- Configure firewall rules

The service is [being retired](https://learn.microsoft.com/en-us/azure/azure-cache-for-redis/retirement-faq): the Basic, Standard and Premium tiers end on 30 September 2028, the Enterprise tiers on 31 March 2027. For a new deployment, run Redis on a virtual machine. Its successor, **Azure Managed Redis**, has not been tested with EmailEngine. According to its [documentation](https://learn.microsoft.com/en-us/azure/redis/architecture), it would need the non-clustered policy, which is limited to 25 GB, and the eviction policy `noeviction`. It has a single database, so the URL must not name another one.

</TabItem>
<TabItem value="gcp" label="Google Cloud Memorystore">

```bash
# Memorystore connection string
EENGINE_REDIS="redis://10.0.0.3:6379"
```

**Recommended tier:** Standard tier with replication

**Configuration:**
- Use Standard tier (not Basic)
- Enable high availability
- Configure VPC peering with EmailEngine
- Set eviction policy to `noeviction`

</TabItem>
<TabItem value="redis-cloud" label="Redis Cloud">

```bash
# Redis Cloud connection string
EENGINE_REDIS="redis://:YOUR_PASSWORD@redis-12345.c1.region.cloud.redislabs.com:12345"
```

**Configuration:**
- Ensure persistence is enabled
- Set eviction policy to `noeviction`
- Enable TLS if required
- Monitor memory usage

</TabItem>
</Tabs>

## Monitoring

| Figure | Command | Act when |
|--------|---------|----------|
| Memory in use against `maxmemory` | `redis-cli INFO memory` | Above 80%. At 100% Redis refuses writes |
| Evicted keys | `redis-cli INFO stats` | `evicted_keys` is above 0: data has been lost |
| Latency | `redis-cli --latency-history -i 1` | It stays above 5 ms |
| Age of the last snapshot | `redis-cli LASTSAVE` | It is older than your longest `save` interval, or `rdb_last_bgsave_status` in `INFO persistence` is not `ok` |
| Fragmentation | `redis-cli INFO memory` | `mem_fragmentation_ratio` stays above 1.5 |

### EmailEngine Prometheus Metrics

```bash
curl https://emailengine.example.com/metrics \
  -H "Authorization: Bearer YOUR_METRICS_TOKEN" | grep redis
```

The endpoint needs a token with the `metrics` scope. The figures it reports about Redis include:

```text
redis_version{version="v7.2.7"} 1
redis_uptime_in_seconds 369345
redis_latency 103542
redis_connected_clients 34
redis_memory_used_bytes 279341568
redis_memory_max_bytes 17179869184
redis_mem_fragmentation_ratio 1.06
redis_instantaneous_ops_per_sec 597
redis_last_save_time 1762178720
```

[Monitoring](/docs/advanced/monitoring#redis-metrics) lists all of them, with alert rules.

## See Also

- [Configuration overview](/docs/configuration) - Where the Redis URL fits among the other settings
- [Environment variables](/docs/configuration/environment-variables#redis) - `EENGINE_REDIS`, the prefix, and the TLS verification switch
- [Performance tuning](/docs/advanced/performance-tuning) - What drives the memory figures above
- [Monitoring](/docs/advanced/monitoring) - Redis metrics worth alerting on
- [Docker installation](/docs/installation/docker) - The shipped compose file and its Redis settings

