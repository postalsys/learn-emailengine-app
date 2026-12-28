---
title: What is EmailEngine? | Email API Introduction
sidebar_label: What is EmailEngine?
description: EmailEngine is a self-hosted email API gateway. Learn how it provides unified REST API access to IMAP, SMTP, Gmail, and Microsoft 365 email accounts.
sidebar_position: 0
keywords:
  - what is EmailEngine
  - email API gateway
  - unified email API
  - IMAP REST API
  - email integration platform
---

import Price from '@site/src/components/Price';

# What is EmailEngine?

**EmailEngine** is self-hosted software that gives an application access to email accounts over one REST API. You run it on your own server, register the mailboxes your application works with, and use HTTP requests and webhooks instead of IMAP, SMTP, the Gmail API and Microsoft Graph.

## How It Fits Together

![Diagram: your application calls the EmailEngine REST API and receives webhooks, EmailEngine keeps its state in Redis and talks to the email providers](/img/diagrams/architecture.svg)

- **Your application** calls the REST API and receives webhooks when something changes in a mailbox
- **EmailEngine** keeps a connection or a subscription open to every registered account, sends queued mail, and delivers webhooks
- **Redis** holds what EmailEngine has to remember: account settings and credentials, the message index, and the queues for outgoing mail and webhooks
- **The email provider** remains the only place where the mailbox itself is stored

EmailEngine does not copy mailboxes. A request for a message list or a message body is answered by reading the mail server at that moment, so the answer always shows the current state, and takes a round trip to the server. The Redis index holds message IDs and flags, which is what EmailEngine compares to notice new, changed and deleted messages. Message content passes through Redis only inside a queued outgoing message or a pending webhook; the [security FAQ](/docs/support/security-faq#is-email-content-stored) has the details.

## Supported Accounts

Every account is used through the same endpoints, whichever backend it is connected with:

| Backend | Accounts | Authentication |
| --- | --- | --- |
| [IMAP and SMTP](/docs/accounts/imap-smtp) | Any provider or mail server with IMAP and SMTP, including Gmail and Microsoft 365 | Password, app password or OAuth2 |
| [Gmail API](/docs/accounts/gmail/gmail-api) | Gmail and Google Workspace | OAuth2, or a [Google service account](/docs/accounts/gmail/google-service-accounts) |
| [Microsoft Graph API](/docs/accounts/microsoft-365/outlook-365) | Microsoft 365 and Outlook.com | OAuth2, delegated or application access |

[Account management](/docs/accounts) compares the backends and helps to choose one.

## What It Does

| Task | Read |
| --- | --- |
| Send, reply, schedule, use templates and mail merge, retry failed deliveries | [Sending emails](/docs/sending) |
| List, search, read, move, flag and delete messages, download attachments | [Receiving emails](/docs/receiving) |
| Get notified of new, changed and deleted messages, bounces, and account problems | [Webhooks](/docs/webhooks/overview) |
| Connect accounts of your users through a hosted form, with OAuth2 token renewal | [Hosted authentication](/docs/accounts/hosted-authentication) |
| Read and change calendars, contacts and tasks (since v2.93.0) | [Calendars and contacts](/docs/calendars-contacts) |
| Give AI agents limited access to the mailboxes over the Model Context Protocol | [MCP](/docs/mcp) |
| Summarize and analyze incoming mail with an AI model | [AI processing](/docs/receiving/ai-processing) |

The same instance serves an admin interface, where accounts, access tokens, queues and settings are managed in a browser:

![EmailEngine dashboard with account, activity and queue counters, and the admin menu on the left](/img/screenshots/dashboard.png)
_The dashboard shows the state of the accounts, recent activity and the queues_

## What EmailEngine Is Not

- **Not a mail server.** It does not host mailboxes or domains, and has no MX records. It connects to mailboxes that already exist at a provider or on a mail server
- **Not a cloud service.** There is no EmailEngine-hosted API to call. You run it on your own server, in a container or on your computer, and look after its updates, backups and capacity
- **Not a mail archive.** When a message is deleted from the mailbox, it is gone from EmailEngine too
- **Not open source.** The source code is [published on GitHub](https://github.com/postalsys/emailengine) for inspection, under a commercial license

## What You Need To Run It

- **Redis** 6.2 or newer, or a compatible service; see [Redis](/docs/configuration/redis#redis-version)
- **Linux, macOS on Apple Silicon, Windows or Docker.** Running from source or npm needs a [supported Node.js release](/docs/installation/source#required-software), the packaged builds bring their own. [Installation](/docs/installation#system-requirements) has the memory and CPU figures
- **A license.** Every instance can run a 14-day trial with no limits, started from the dashboard without an account. After it, the [Developer plan](/docs/licensing#developer-plan) is free for development and testing, and [Starter](/docs/licensing#starter)<Price tier="starter" monthly /> and [Business](/docs/licensing#business)<Price monthly /> cover production. [Licensing](/docs/licensing#plans) compares them

## See Also

- [Quick Start](/docs/getting-started/quick-start) - Install EmailEngine, connect a test mailbox, send and receive a message
- [Installation](/docs/installation) - Every supported way to run EmailEngine
- [API Reference](/docs/api-reference) - Authentication, conventions, and error handling
- [EmailEngine vs Nylas](/docs/comparison/emailengine-vs-nylas) - How a self-hosted gateway differs from a managed service
- [Compliance and data handling](/docs/deployment/compliance) - What is stored, and what leaves your server
