---
title: Deployment Overview
description: Choose how to run EmailEngine in production, and what to set up around it - Redis, HTTPS, health checks, backups, failover and updates
sidebar_position: 1
---

# Deploying EmailEngine

A production deployment is one EmailEngine process, one Redis database that holds all of its data, and a reverse proxy that terminates HTTPS. This page helps you choose where to run them and lists what to set up around them.

```mermaid
graph LR
    Clients[Your application<br/>and admin browsers] -->|HTTPS| Proxy[Reverse proxy]
    Proxy -->|HTTP, port 3000| EmailEngine[EmailEngine<br/>one instance]
    EmailEngine --> Redis[(Redis<br/>all data)]
    EmailEngine <--> Mail[Mail servers and<br/>provider APIs]

    style Proxy fill:#e1f5ff,color:#1c1e21
    style EmailEngine fill:#e8f5e9,color:#1c1e21
    style Redis fill:#f3e5f5,color:#1c1e21
```

:::warning[One instance per Redis database]
EmailEngine does not scale horizontally. Two instances on the same Redis database both sync every account, deliver every webhook twice, and overwrite each other's state. This also rules out rolling updates that start the new version before the old one has stopped.
:::

## Choose a Method

| Method | Choose it when |
|--------|----------------|
| [Automated installer](/docs/installation/linux#method-1-automated-installer-ubuntudebian) | You have a fresh Ubuntu or Debian server. Sets up EmailEngine, Redis, and HTTPS in one run |
| [SystemD service](/docs/deployment/systemd) | You manage the Linux server yourself and run the binary or a [source installation](/docs/installation/source) |
| [Docker Compose](/docs/installation/docker#docker-compose-recommended) | You run containers on a single host |
| [Kubernetes](/docs/deployment/kubernetes) | You already operate a cluster. It gives you restarts, probes, and Secrets, not more replicas |
| [Render.com](/docs/deployment/render) | You want managed hosting without a server |

[Choosing a Host](/docs/deployment/hosting) compares providers. Read it before you rent a server, because some of them block the ports EmailEngine sends mail through.

Except for the installer and Render, HTTPS is yours to set up:

| In front of EmailEngine | Choose it when |
|-------------------------|----------------|
| [Caddy](/docs/deployment/caddy) | You start from nothing. It gets and renews the certificate on its own |
| [Nginx](/docs/deployment/nginx-proxy) | You already run Nginx on the server |
| [Cloudflare Tunnel](/docs/deployment/cloudflare-tunnel) | The server must have no open inbound ports, or has no public address |
| [Gateway](/docs/deployment/kubernetes#4-expose-it-with-a-gateway) | You run on Kubernetes |

## Production Checklist

### Redis

- [ ] Redis 6.2 or newer, stand-alone, with `maxmemory-policy noeviction` and [persistence](/docs/configuration/redis#persistence-configuration-recommended)
- [ ] [Enough memory](/docs/configuration/redis#memory-sizing): 1-2 MiB per account, provisioned twice over
- [ ] Close to EmailEngine, on the same host or in the same data center
- [ ] Protected with a password and not reachable from the internet

### EmailEngine

- [ ] `EENGINE_SECRET` set to a random value and stored outside the server, so that stored credentials are [encrypted](/docs/deployment/encryption)
- [ ] [Admin password](/docs/deployment/admin-authentication) set
- [ ] **Service URL** set to the public `https://` address
- [ ] [License](/docs/licensing) registered
- [ ] `EENGINE_LOG_LEVEL=info`. The default, `trace`, logs every IMAP command

### Network

- [ ] HTTPS in front of EmailEngine, and port 3000 reachable only from the proxy
- [ ] `EENGINE_API_PROXY_ADDRESSES` set to the [address of the proxy](/docs/configuration/environment-variables#trusted-proxy-addresses)
- [ ] The API reachable only from your own backend, if possible

### Operations

- [ ] [Health checks](#health-check-endpoint) and [Prometheus metrics](/docs/advanced/monitoring#prometheus-metrics) monitored
- [ ] Logs [collected](/docs/advanced/logging#log-aggregation)
- [ ] Redis data [backed up](/docs/configuration/redis#backups), and a restore tested

The [security checklist](/docs/deployment/security#security-checklist) goes further.

## Health Check Endpoint

Three endpoints answer without authentication:

| Endpoint | Answers | Use it for |
|----------|---------|------------|
| `GET /health/ready` | `200` when every account worker runs, an enabled SMTP server or IMAP proxy listens, and Redis works. `503` with a `code` otherwise | Readiness probes and load balancers |
| `GET /health/live` | `200` while the process runs, whatever the state of Redis | Liveness probes that restart the process |
| `GET /health` | The same as `/health/ready` | Uptime monitors, and releases before v2.86.0, which have no other endpoint |

```bash
curl https://emailengine.example.com/health/ready
```

```json
{
  "success": true
}
```

Do not restart EmailEngine on a failed `/health` or `/health/ready`: both fail while Redis is away, and a restart does not help with that. The [monitoring page](/docs/advanced/monitoring#health-check-endpoints) lists the error codes, and describes [`GET /v1/instance/health`](/docs/advanced/monitoring#instance-health) (since v2.99.0), which reports problems with the license, workers, queues, webhooks, and certificates to a client with an access token.

## Scaling

Give the one instance more CPU cores and memory, and raise the worker counts to match:

```bash
EENGINE_WORKERS=16
EENGINE_WORKERS_WEBHOOKS=8
EENGINE_WORKERS_SUBMIT=4
```

An instance configured like this handles several thousand accounts. Beyond that, split the accounts over fully separate EmailEngine instances, each with its own Redis database. [Scaling EmailEngine](/docs/advanced/performance-tuning#scaling-emailengine) covers both.

## Failover

EmailEngine keeps its state in Redis, so a replacement instance continues where the failed one stopped. Two things need to survive a failure:

- **Redis.** Run a primary with a replica. EmailEngine connects to a single `redis://` or `rediss://` address and does not speak the Sentinel or Cluster protocols, so put the promoted server behind the same address: a virtual IP, a DNS name you update, or a proxy that follows the primary
- **The EmailEngine host.** Keep a second host with the same version and the same configuration, `EENGINE_SECRET` included, and with the service **stopped**

When the primary host fails, make sure its EmailEngine is really down, then start the service on the standby and point the proxy at it. An orchestrator that never runs two copies at once, such as a Kubernetes Deployment with the `Recreate` strategy, does the same without a standby host.

## Moving to Another Server

Export the accounts and settings to an encrypted file and import it on the new server, or move the Redis database. [Moving to Another Server](/docs/deployment/moving-servers) compares the two and has the steps.

## Updating EmailEngine

Every update stops the old version before the new one starts, so the API is unavailable for the length of a restart. EmailEngine syncs the changes it missed when it is back, and sends webhooks for the mail that arrived in the meantime.

1. [Back up Redis](/docs/configuration/redis#backups). To return to an older version after a problem, restore this backup, because a newer version may have changed the stored data
2. Read the [release notes](https://github.com/postalsys/emailengine/releases) of the versions in between
3. Update as described for your installation: [installer](/docs/installation/linux#upgrade), [binary](/docs/installation/linux#upgrade-the-binary), [source](/docs/installation/source#upgrade), [Docker](/docs/installation/docker#upgrade), [Kubernetes](/docs/deployment/kubernetes#update-emailengine), or [Render](/docs/deployment/render#update-emailengine)

## See Also

- [Security](/docs/deployment/security) - What to lock down before going live
- [Choosing a Host](/docs/deployment/hosting) - Blocked mail ports, managed Redis, and one-click deployments
- [TLS Certificates](/docs/deployment/tls-certificates) - Certificates for the listeners EmailEngine runs itself
- [Compliance and Data Handling](/docs/deployment/compliance) - What EmailEngine stores and what it sends out
- [Monitoring](/docs/advanced/monitoring) - Metrics, alerts, and health checks for a running instance
