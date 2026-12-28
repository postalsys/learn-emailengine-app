---
title: Render.com Deployment
description: Deploy EmailEngine to Render.com from the shipped blueprint, with a managed Redis-compatible Key Value instance
sidebar_position: 5
---

# Deploy EmailEngine on Render.com

[Render](https://render.com/) runs EmailEngine as a Node.js web service, with a managed, Redis-compatible Key Value instance next to it. Both are paid services; see [Render's pricing](https://render.com/pricing).

What to know before you choose Render:

- **Only the API and the admin interface are public.** Render forwards one HTTP port per web service, so the SMTP server and the IMAP proxy of EmailEngine cannot be reached from the internet
- **Outbound port 25 is blocked** on all services, and ports 465 and 587 as well on free ones. The usual submission ports work on a paid web service
- **A deploy briefly runs two instances.** See [Avoid Overlapping Instances](#avoid-overlapping-instances)

Statements about Render on this page were checked against its documentation on 2026-12-28.

## Deploy From the Blueprint

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/postalsys/emailengine)

The button reads `render.yaml` in the EmailEngine repository, creates the two services described below, and generates `EENGINE_SECRET`. When the deploy has finished, continue with [After the First Deploy](#after-the-first-deploy).

### What the Blueprint Creates

**The web service `emailengine`** is built from the GitHub repository with `npm install --omit=dev` and started with `npm start`. It runs one instance on the `pro` plan, which Render now calls `2c-4g` (2 CPU, 4 GB of memory). A push to the repository does not redeploy it.

**The Key Value instance `ee-redis`** uses the `standard` plan, now `1g` (1 GB of memory). Its `maxmemoryPolicy` is `noeviction`, which EmailEngine requires; the Render default, `allkeys-lru`, would drop EmailEngine's data when the memory runs out. It accepts connections only from your other Render services.

**Environment variables** of the web service:

| Variable | Value | Purpose |
|----------|-------|---------|
| `EENGINE_REDIS` | Connection string of `ee-redis` | Filled in by Render |
| `EENGINE_SECRET` | Generated | Encrypts stored credentials. [Keep a copy](#backup) |
| `EENGINE_WORKERS` | `2` | Account worker threads |
| `EENGINE_TIMEOUT` | `30s` | How long an API request waits for a mailbox operation |
| `EENGINE_HOST` | `0.0.0.0` | Lets Render reach the service |
| `EENGINE_API_PROXY` | `1` | Reads the client address from the header Render sets |
| `EENGINE_MAX_SIZE` | `25M` | Largest attachment accepted on submit and upload |

`EENGINE_PORT` is not set. EmailEngine listens on the port in `PORT`, which Render sets to `10000`.

Render picks the Node.js version from the `engines` field of EmailEngine's `package.json`, which resolves to the newest Node.js release. To stay on a certain line, set the `NODE_VERSION` environment variable, for example to `24`.

## Set It Up by Hand

The same deployment without the blueprint.

### Step 1: Create the Key Value Instance

1. In the [Render dashboard](https://dashboard.render.com), choose **New** > **Key Value**

2. Enter a name, choose the region the web service will use, set **Maxmemory Policy** to `noeviction`, and pick a paid plan. The free plan does not store data on disk

3. Create the instance and copy its internal URL from the **Connect** menu. It looks like `redis://red-xxxxxxxx:6379`

### Step 2: Create the Web Service

1. Choose **New** > **Web Service**

2. Enter the public Git repository `https://github.com/postalsys/emailengine`

3. Fill in the form:

   | Field | Value |
   |-------|-------|
   | Name | `emailengine`, or any name |
   | Language | Node |
   | Region | The region of the Key Value instance |
   | Branch | `master` |
   | Build Command | `npm install --omit=dev` |
   | Start Command | `npm start` |
   | Plan | At least 2 GB of memory; see [System Requirements](/docs/installation#system-requirements) |

4. Add the [environment variables of the blueprint](#what-the-blueprint-creates). Use the internal URL as `EENGINE_REDIS`, and the output of `openssl rand -hex 32` as `EENGINE_SECRET`

5. Create the service

The **Logs** tab shows the progress. EmailEngine is up when the line `Started API server thread` appears. The address of the service, `https://<name>.onrender.com`, is at the top of the page.

## After the First Deploy

Open the address of the service and do these at once, because until a password is set, anyone who opens the address gets the admin interface:

1. **Set the admin password** with **Enable authentication** on the warning card
2. **Start the trial or register a license** on the **License** page
3. **Set the Service URL** under **Configuration** > **General** to the public address

[After Installation](/docs/installation#after-installation) describes these steps and what comes next.

### Avoid Overlapping Instances

When Render deploys or restarts a web service, it starts the new instance first and stops the old one about a minute after the new one is ready. For that time two EmailEngine instances work on the same Redis database, which EmailEngine [does not support](/docs/deployment#scaling): both sync every account, and webhooks are sent twice.

Render stops the old instance first if the service has a [persistent disk](https://render.com/docs/disks). Attach the smallest one to the web service, at any mount path. EmailEngine does not use the disk; it only changes the order. Each deploy then takes the service offline for the length of a restart.

Keep the number of instances at `1` for the same reason.

### Health Check

By default Render only checks that the port accepts connections. To have it check that EmailEngine answers requests, set the health check path under **Settings** to `/health/live`.

Do not use `/health` or `/health/ready` here. Both also fail while Redis is not available, and Render restarts a service that fails its health check for 60 seconds, which does not bring Redis back. Use them in an uptime monitor instead; see [Health Check Endpoint](/docs/deployment#health-check-endpoint).

### Custom Domain

Add the domain under **Settings** > **Custom Domains** and create the DNS record Render shows. Once the certificate is in place, change the **Service URL** in EmailEngine to the new address, and update the redirect URLs of your [OAuth2 applications](/docs/accounts/oauth2-setup) at Google and Microsoft.

### Environment Variables

Edit them on the **Environment** tab; saving redeploys the service. [Environment Variables](/docs/configuration/environment-variables) lists them all. OAuth2 applications, webhooks, and most other options are not environment variables but settings, which you change in the admin interface or provision with [`EENGINE_SETTINGS`](/docs/configuration/prepared-settings).

## Update EmailEngine

In the Render dashboard, open the web service and choose **Manual Deploy** > **Deploy latest commit**. Render builds the current `master` branch of EmailEngine, and installs a newer Node.js if there is one.

## Scale

Move the web service to a larger plan when its memory use on the **Metrics** tab stays high, and raise `EENGINE_WORKERS` with the number of CPUs. Move the Key Value instance to a larger plan before its memory fills up: with `noeviction` it refuses writes when it is full, and EmailEngine stops working. [Performance Tuning](/docs/advanced/performance-tuning) has the details.

## Backup

EmailEngine's data is in the Key Value instance, and the credentials in it are encrypted with `EENGINE_SECRET`.

- **Copy `EENGINE_SECRET`** from the **Environment** tab and keep it outside Render. If you recreate the services from the blueprint, Render generates a new secret, which cannot decrypt the old data
- **Download a snapshot** from a machine outside Render. Add the address of the machine to the inbound IP rules of the Key Value instance, and use the external URL from its **Connect** menu:

  ```bash
  redis-cli -u "$EXTERNAL_URL" --rdb ./emailengine-dump.rdb
  ```

The Render documentation describes no way to load such a file into a Key Value instance. To restore it, put the file in place of `dump.rdb` on a Redis server of your own, and point `EENGINE_REDIS` at that server.

## See Also

- [Deployment Overview](/docs/deployment) - The other hosting options
- [Environment Variables](/docs/configuration/environment-variables) - Every variable the blueprint sets, and the rest
- [Redis Configuration](/docs/configuration/redis) - What EmailEngine needs from Redis
- [Security](/docs/deployment/security) - Hardening a hosted deployment
- [Performance Tuning](/docs/advanced/performance-tuning) - Sizing the service for the account count
