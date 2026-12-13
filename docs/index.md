---
title: EmailEngine - Self-Hosted Email API for Developers
sidebar_label: Self-Hosted Email API for Developers
sidebar_position: 0
description: Build email, calendar, contact and task features into your app with EmailEngine's unified REST API. Self-hosted gateway for IMAP, SMTP, Gmail API, Microsoft Graph and CalDAV/CardDAV. Priced by plan, with a free Developer plan, not per mailbox.
slug: /
keywords:
  - email API
  - IMAP API
  - SMTP API
  - self-hosted email
  - email integration
  - email gateway
  - REST API email
  - Gmail API alternative
  - Nylas alternative
  - calendar API
  - contacts API
---

import Price from '@site/src/components/Price';

# Self-Hosted Email API for Developers

**EmailEngine** is a self-hosted email API that lets you add email functionality to any application. Access Gmail, Outlook, and any IMAP mailbox through a single REST API. Unlike per-mailbox services like Nylas, EmailEngine is priced by plan: the Business plan<Price monthly /> has no limit on connected mailboxes, so the fee does not grow with their number, and the free Developer plan covers development and testing.

## What Can You Do With EmailEngine?

### Send Emails

Send emails through any email provider with a single API endpoint. EmailEngine handles SMTP connections, OAuth2 authentication, retries, and delivery tracking.

```bash
curl -X POST "https://emailengine.example.com/v1/account/user123/submit" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "to": [{ "address": "user@example.com" }],
    "subject": "Hello from EmailEngine",
    "html": "<p>Your message here</p>"
  }'
```

### Receive Emails in Real-Time

Get a webhook notification when a new email arrives, with no polling required.

```json
{
  "account": "user123",
  "path": "INBOX",
  "event": "messageNew",
  "data": {
    "id": "AAAAAQAACnA",
    "uid": 1838,
    "unseen": true,
    "subject": "Re: Meeting tomorrow",
    "from": { "name": "Ann Client", "address": "client@example.com" },
    "messageId": "<abc123@mail.example.com>"
  }
}
```

[The full payload](/docs/webhooks/messagenew) carries the envelope, the headers, the attachment list, and a reference for fetching the body.

### Manage Email Accounts

Register and manage multiple email accounts with automatic connection handling.

```bash
curl -X POST "https://emailengine.example.com/v1/account" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "account": "user123",
    "name": "User 123",
    "email": "user@gmail.com",
    "oauth2": {
      "provider": "AAABlf_0iLgAAAAQ",
      "refreshToken": "1//0gExampleRefreshTokenFromGoogle",
      "auth": { "user": "user@gmail.com" }
    }
  }'
```

`provider` is the ID of an [OAuth2 application](/docs/accounts/oauth2-setup) registered in EmailEngine, and `refreshToken` comes from that application's authorization flow. EmailEngine can also [run the flow for you](/docs/accounts/hosted-authentication), in which case neither value is yours to supply.

### Search and Organize

Search messages, organize mailboxes, manage flags, and download attachments.

### Calendars, Contacts and Tasks

Read and change the calendars, contacts and tasks of a registered account through the same API, and receive webhooks when they change. Microsoft 365 and Outlook accounts go through Microsoft Graph, Google accounts through the Google APIs, and other accounts through CalDAV and CardDAV. [Calendars and Contacts](/docs/calendars-contacts) covers the endpoints and events.

### Connect AI Agents

Expose the connected mailboxes to AI agents over the [Model Context Protocol](/docs/mcp). Point an MCP client at `/mcp`, hand it a narrowed access token, and it can search, read, file, draft and send mail without ever holding a mailbox credential. The endpoint is off until an administrator turns it on under **Configuration > MCP**.

```bash
# Register EmailEngine as an MCP server in Claude Code
claude mcp add --transport http emailengine https://emailengine.example.com/mcp \
  --header "Authorization: Bearer YOUR_ACCESS_TOKEN"
```

## Why EmailEngine?

### One API for All Providers

- **IMAP/SMTP** - Works with any email provider
- **Gmail API** - Native Gmail integration with Cloud Pub/Sub
- **Microsoft Graph API** - Native Microsoft 365 and Outlook integration
- **Consistent interface** across all provider types

### Built for SaaS Applications

- **Multi-account** - Manage thousands of email accounts
- **OAuth2 support** - Built-in OAuth2 for Gmail, Google Workspace, Microsoft 365
- **Webhooks** - Notifications for mail, account, calendar, contact and task events
- **Queue management** - Automatic retries and delivery tracking

### Running It Yourself

- **Self-hosted** - The mail and the credentials stay on your infrastructure
- **Tunable** - Worker counts, connection limits, and Redis sit under your control
- **Self-healing** - Dropped connections are re-established with backoff and failed deliveries retried
- **Persistent** - One IMAP connection per account stays open, so reads do not pay for a login on every request

## Quick Start

Five steps from an empty install to a message in your webhook endpoint:

1. **[Install EmailEngine](/docs/installation)** - Set up with Docker, npm, or on platforms like Render.com
2. **[Start a Trial](/docs/licensing#free-trial)** - Or register a license key; without one the API refuses requests
3. **[Add Your First Account](/docs/getting-started/quick-start)** - Register an email account via API
4. **[Send an Email](/docs/sending/basic-sending)** - Submit your first message
5. **[Receive Webhooks](/docs/webhooks/overview)** - Get notified of new emails

## Common Use Cases

### Email-Integrated SaaS

Build email functionality into your SaaS application:

- Send transactional emails from user accounts
- Receive and process incoming emails
- Integrate customer email into your CRM
- [Read the CRM integration guide →](/docs/integrations/crm)

### Email Automation

Automate email workflows:

- Auto-respond to incoming emails
- Forward emails based on rules
- Track email threads and replies
- [Learn about email threading →](/docs/sending/threading)

### Customer Support

Integrate email into your support system:

- Manage multiple support email accounts
- Track email conversations
- Send templated responses
- [Explore mail merge →](/docs/sending/mail-merge)

### Email Analytics

Analyze email communications:

- Track email delivery and opens
- Generate AI-powered email summaries
- Monitor email activity across accounts
- [See AI integration →](/docs/receiving/ai-processing)

## Architecture Overview

EmailEngine works as a middleware between your application and email providers:

![EmailEngine Architecture](/img/diagrams/architecture.svg)

**How it works:**

1. **Your Application** - Makes REST API calls to EmailEngine and receives webhook notifications
2. **EmailEngine** - Maintains persistent connections to email providers and manages data synchronization
3. **Redis** - Stores email metadata, message queues, and account data for fast access
4. **Email Providers** - Gmail, Outlook, Microsoft 365, and any IMAP/SMTP server

**Data flows:**

- **API requests**: Your app calls EmailEngine REST API → EmailEngine connects to email providers or retrieves from Redis
- **Webhooks**: Email providers send updates → EmailEngine processes → Your app receives webhook notifications
- **Data storage**: EmailEngine keeps the message index, account data and job queues in Redis. Message content is read from the mailbox on demand; only queued outbound messages and pending webhook payloads pass through Redis, until they are delivered

## API Reference

The REST API is documented in four parts, plus the generated endpoint reference:

- **[API Overview](/docs/api-reference)** - Authentication, conventions, error handling
- **[Account Management](/docs/api-reference/accounts-api)** - Register and manage accounts
- **[Sending Emails](/docs/api-reference/sending-api)** - Submit endpoint and options
- **[Message Operations](/docs/api-reference/messages-api)** - List, search, and manage emails
- **[Full endpoint reference](/docs/api/emailengine-api)** - Every endpoint with its request and response schema

## Get Help

- **[Troubleshooting Guide](/docs/troubleshooting)** - Common issues and solutions
- **[GitHub Issues](https://github.com/postalsys/emailengine/issues)** - Report reproducible bugs
- **[Support](/docs/support)** - Support channels and what a subscription covers

## System Requirements

Redis, and Node.js 22.19 or newer when running from source (Node.js 20 up to v2.88.0); the packaged builds carry their own runtime. [Installation](/docs/installation#system-requirements) has the memory figures and what drives them.

## License

EmailEngine needs a license key to sync accounts and serve the API. [Licensing](/docs/licensing) compares the plans:

- **[14-Day Free Trial](/docs/licensing#free-trial)** - Full features, no credit card required, started from your own EmailEngine dashboard
- **[Developer plan](/docs/licensing#developer-plan)** - Free, for development and testing, not for production use: 5 email accounts on one server
- **[Starter](/docs/licensing#starter)** - For production on up to 6 servers with 25 email accounts each<Price tier="starter" monthly />
- **[Business](/docs/licensing#business)** - For production with no limit on email accounts, servers or license keys<Price monthly />

---

## Next Steps

**New to EmailEngine?**

1. [Read the introduction](/docs/getting-started/introduction) to understand what EmailEngine can do
2. [Follow the quick start guide](/docs/getting-started/quick-start) to get your first email working
3. [Set up OAuth2 for Gmail](/docs/accounts/gmail/gmail-imap) or [Outlook](/docs/accounts/microsoft-365/outlook-365)

**Ready to build?**

- [Explore the API reference](/docs/api-reference) to see all available endpoints
- [Connect an AI agent over MCP](/docs/mcp) to let assistants work with the mailboxes directly
- [Check out integration examples](/docs/integrations) for PHP, CRM, AI, and more
- [Read about performance tuning](/docs/advanced/performance-tuning) for production deployments

**Need inspiration?**

- [See the CRM integration guide](/docs/integrations/crm) for a complete architecture example
- [Explore AI integration](/docs/receiving/ai-processing) for email summarization and automation
- [Compare EmailEngine vs Nylas](/docs/comparison/emailengine-vs-nylas) to understand the differences

---

## Frequently Asked Questions

### What is EmailEngine?

EmailEngine is a self-hosted email gateway that provides a unified REST API for accessing email accounts. It supports IMAP, SMTP, Gmail API, and Microsoft Graph API, letting you build email features into your application without dealing with protocol complexity.

### How is EmailEngine different from Nylas?

EmailEngine is self-hosted and priced by plan, while Nylas is a managed service charging per connected mailbox. EmailEngine gives you full data control, and its Business plan, with no limit on mailboxes, comes out ahead once the mailbox count passes a crossover that depends on both vendors' current prices. [See detailed comparison →](/docs/comparison/emailengine-vs-nylas)

### What email providers does EmailEngine support?

EmailEngine works with any email provider: Gmail, Google Workspace, Microsoft 365, Outlook.com, Yahoo, FastMail, and any IMAP/SMTP compatible email service.

### Is EmailEngine free?

The Developer plan is free for development and testing, with 5 email accounts on one server, and a 14-day free trial runs with no limits. Production use requires a Starter or Business subscription, billed yearly or monthly, from [postalsys.com/plans](https://postalsys.com/plans). See [Licensing](/docs/licensing) for what each plan includes.

### Can I use EmailEngine to send emails?

Yes. EmailEngine supports sending emails via SMTP or native APIs (Gmail API, Microsoft Graph) with features like attachments, HTML content, templates, mail merge, and delivery tracking.

### Can AI agents use EmailEngine?

Yes. EmailEngine includes an [MCP server](/docs/mcp), so any Model Context Protocol client - Claude Code, Cursor, a claude.ai connector, or your own agent - can work with the connected mailboxes through a curated tool set. Agents authenticate with narrowed EmailEngine access tokens, so you decide which account they reach and whether they may only read or also send.

### Where is my email data stored?

EmailEngine keeps the message index (UIDs, flags, folder structure), account configuration and job queues in Redis, on your infrastructure. Message content is read from the mailbox on demand and is not copied to third-party servers. A queued outbound message and a pending webhook payload sit in Redis until they are delivered; the [security FAQ](/docs/support/security-faq#is-email-content-stored) has the details.

## See Also

- [Introduction](/docs/getting-started/introduction) - What EmailEngine is, and what it is not
- [Quick Start](/docs/getting-started/quick-start) - Install, connect an account, send a message
- [API Reference](/docs/api-reference) - Authentication, conventions, and error handling
- [Webhooks overview](/docs/webhooks/overview) - Receiving events instead of polling
- [Licensing and privacy](/docs/licensing) - Trial terms, and what leaves your server
