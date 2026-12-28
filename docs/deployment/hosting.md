---
title: Choosing a Host
description: Compare hosting providers for EmailEngine by the outbound mail ports they block and the managed Redis they offer, and find the one-click deployments
sidebar_position: 2
---

# Choosing a Host for EmailEngine

EmailEngine runs on any server or container platform that can keep one process running all the time. Three things rule out more hosts than CPU and memory do:

- **Outbound mail ports.** Many providers block some or all of them
- **One instance at a time.** A platform that starts the new version before it stops the old one runs [two instances on one Redis database](/docs/deployment#scaling) during a deploy
- **A Redis that keeps its data.** Redis is EmailEngine's database, not a cache

If you have no preference, take a virtual server of a provider that leaves port 587 open, and run the [automated installer](/docs/installation/linux#method-1-automated-installer-ubuntudebian) or [Docker Compose](/docs/installation/docker) on it. Redis then runs on the same machine, where it is fastest.

## Outbound Mail Ports

EmailEngine reads IMAP accounts over port 993, which none of these providers list as blocked. To send, an account with an SMTP server needs port 465 or 587, whichever that server uses. Accounts on the Gmail API or Microsoft Graph [send over HTTPS](/docs/accounts) and need neither. Port 25 matters only for a mail server that accepts submissions there.

| Provider | Port 465 | Port 587 | Port 25 |
|----------|----------|----------|---------|
| [Google Compute Engine](https://docs.cloud.google.com/compute/docs/tutorials/sending-mail) | Open | Open | Blocked |
| [Render](https://render.com/docs/outbound-connections), paid services | Open | Open | Blocked |
| [Amazon EC2](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/ec2-resource-limits.html) | No block documented | No block documented | Blocked by default |
| [Azure virtual machines](https://learn.microsoft.com/en-us/azure/virtual-network/troubleshoot-outbound-smtp-connectivity) | No block documented | Open | Depends on the subscription |
| [Hetzner Cloud](https://docs.hetzner.com/cloud/servers/faq/) | Blocked by default | No block documented | Blocked by default |
| [Railway](https://docs.railway.com/networking/outbound-networking) | Pro plan and above | Pro plan and above | Pro plan and above |
| [DigitalOcean Droplets](https://docs.digitalocean.com/support/why-is-smtp-blocked/) | Blocked | Blocked | Blocked |

Checked against the documentation of each provider on 2026-12-28. To test a server before you install anything on it:

```bash
timeout 5 bash -c '</dev/tcp/smtp.gmail.com/465' && echo "465 open"
timeout 5 bash -c '</dev/tcp/smtp.gmail.com/587' && echo "587 open"
```

On a host that blocks the ports, accounts can still send through an [SMTP gateway](/docs/sending/smtp-gateways) that listens on another port.

## Managed Redis

A Redis on the same server is enough for most instances. If you use a managed one instead, put it in the same region as EmailEngine, and check it against the [compatibility matrix](/docs/configuration/redis#compatibility-matrix) first. The product you find first is not always one that works:

| Cloud | Use | Not |
|-------|-----|-----|
| AWS | ElastiCache with cluster mode disabled, at least one replica and Multi-AZ | MemoryDB, or ElastiCache with cluster mode |
| Google Cloud | Memorystore for Redis, Standard tier | Basic tier, which has no replica |
| Azure | A Redis of your own on a virtual machine | A new Azure Cache for Redis, which is being [retired](/docs/configuration/redis#service-specific-configuration) |

## Ready-Made Deployments

### Render

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/postalsys/emailengine)

Creates the web service and a managed Redis from the blueprint in the EmailEngine repository. [Render.com Deployment](/docs/deployment/render) describes the setup and what to change after the first deploy.

### Easypanel

[![Deploy on Easypanel](https://easypanel.io/img/deploy-on-easypanel-40.svg)](https://easypanel.io/templates/emailengine)

[Easypanel](https://easypanel.io) is a self-hosted Docker control panel. Easypanel maintains the EmailEngine template, not Postal Systems. It creates the EmailEngine container and a password-protected Redis with `noeviction`, generates `EENGINE_SECRET`, and enables the built-in SMTP server. Change two form fields before deploying (template checked 2026-12-28):

- **App Service Image** defaults to an older release. Set it to `postalsys/emailengine:v2`
- **SMTP Password** defaults to `password`, and the template publishes the SMTP port

### Hostinger VPS

[Hostinger](https://www.hostinger.com/applications/emailengine) offers EmailEngine as a one-click Docker application on its VPS plans. Hostinger maintains the deployment and does not publish its configuration. After the first deploy, check the dashboard for the "Unsafe Redis eviction policy" banner, and if it appears, set `maxmemory-policy noeviction` on the Redis instance; see [Memory Eviction Policy](/docs/configuration/redis#memory-eviction-policy-required).

### DigitalOcean Marketplace

DigitalOcean blocks outbound ports 25, 465, and 587 on all Droplets. EmailEngine can receive mail there, but accounts with an SMTP server cannot send unless the server listens on another port. Choose it for accounts that use the Gmail API or Microsoft Graph, or for receiving only.

[![DigitalOcean](/img/external/QBubXuGF1M.svg)](https://marketplace.digitalocean.com/apps/emailengine?refcode=90a107552b31)

The Droplet image has EmailEngine and Redis installed. It contained EmailEngine v2.84.1 on 2026-12-28, so upgrade it after the first start with `sudo /opt/upgrade-emailengine.sh`. The image runs EmailEngine on a Node.js installed from NodeSource, which has to be upgraded separately; the **Upgrade instructions** page of the admin interface (`/admin/upgrade`) shows the commands.

## Platforms That Do Not Fit

- **Google Cloud Run** starts a new revision next to the old one and can replace an instance at any time. Use Compute Engine, or GKE with the [Kubernetes manifests](/docs/deployment/kubernetes)
- **Cloudflare Containers** have no persistent disk and no guaranteed run time; see [Cloudflare Containers](/docs/deployment/cloudflare-tunnel#cloudflare-containers). A [Cloudflare Tunnel](/docs/deployment/cloudflare-tunnel) in front of a server works
- **Function platforms**, such as AWS Lambda, run code per request. EmailEngine keeps its mail server connections open all the time

## See Also

- [Installing EmailEngine](/docs/installation) - The builds, and how to start each of them
- [Deployment Overview](/docs/deployment) - The production checklist, failover and updates
- [Redis Configuration](/docs/configuration/redis) - What EmailEngine needs from Redis, and settings for managed services
- [Performance Tuning](/docs/advanced/performance-tuning) - Sizing the server for the account count
- [Security](/docs/deployment/security) - What to lock down before going live
