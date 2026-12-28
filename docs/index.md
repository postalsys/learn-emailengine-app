---
title: EmailEngine - Self-Hosted Email API for Developers
sidebar_label: Overview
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

**EmailEngine** gives your application one REST API for sending, reading and tracking mail in Gmail, Microsoft 365, Outlook.com and any IMAP mailbox. It runs on your own infrastructure, so the mail and the credentials stay there. It is priced by plan rather than per mailbox: the Business plan<Price monthly /> has no limit on connected mailboxes, and the Developer plan is free for development and testing.

This site documents the installation, configuration and API of EmailEngine.

## Start Here

1. [What is EmailEngine?](/docs/getting-started/introduction) - How it works, what it stores, and what it is not
2. [Quick start](/docs/getting-started/quick-start) - Install it, connect a test mailbox, send and receive a message
3. [Connect your accounts](/docs/accounts) - Choose between IMAP and SMTP, the Gmail API and Microsoft Graph
4. [API reference](/docs/api-reference) - Authentication, conventions and every endpoint

## What the API Looks Like

Send a message from a registered account:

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

Receive a [webhook](/docs/webhooks/messagenew) when a message arrives in it, shortened here:

```json
{
  "account": "user123",
  "path": "INBOX",
  "event": "messageNew",
  "data": {
    "id": "AAAAAQAACnA",
    "unseen": true,
    "subject": "Re: Meeting tomorrow",
    "from": { "name": "Ann Client", "address": "client@example.com" },
    "messageId": "<abc123@mail.example.com>"
  }
}
```

Both work the same way for every type of account.

## Find a Topic

| Topic | Pages |
| --- | --- |
| **Install and run** | [Installation](/docs/installation), [Configuration](/docs/configuration), [Deployment](/docs/deployment), [Monitoring](/docs/advanced/monitoring) |
| **Accounts** | [Gmail](/docs/accounts/gmail/gmail-imap), [Microsoft 365 and Outlook.com](/docs/accounts/microsoft-365/outlook-365), [IMAP and SMTP](/docs/accounts/imap-smtp), [Hosted authentication form](/docs/accounts/hosted-authentication) |
| **Sending** | [Sending emails](/docs/sending/basic-sending), [Replies and forwards](/docs/sending/replies-forwards), [Templates](/docs/sending/templates), [Mail merge](/docs/sending/mail-merge), [Bounces](/docs/sending/deliverability/bounces) |
| **Receiving** | [Message operations](/docs/receiving/message-operations), [Searching](/docs/receiving/searching), [Attachments](/docs/receiving/attachments), [Tracking replies](/docs/receiving/tracking-replies) |
| **Webhooks** | [Overview](/docs/webhooks/overview), [Webhook routing](/docs/webhooks/webhook-routing), [All events](/docs/reference/webhook-events) |
| **Calendars, contacts and tasks** | [Overview](/docs/calendars-contacts) |
| **AI** | [MCP endpoint for AI agents](/docs/mcp), [AI processing of incoming mail](/docs/receiving/ai-processing) |
| **Integrations** | [PHP](/docs/integrations/php), [CRM](/docs/integrations/crm), [Low-code platforms](/docs/integrations/low-code) |
| **Problems** | [Troubleshooting](/docs/troubleshooting), [Error codes](/docs/api-reference/error-codes), [Support](/docs/support) |

## Plans

| Plan | Use | Email accounts |
| --- | --- | --- |
| [14-day trial](/docs/licensing#free-trial) | Evaluation, started from the dashboard without an account | No limit |
| [Developer plan](/docs/licensing#developer-plan) | Free, for development and testing, not for production | 5 on one server |
| [Starter](/docs/licensing#starter) | Production<Price tier="starter" monthly /> | 25 per server, on up to 6 servers |
| [Business](/docs/licensing#business) | Production<Price monthly /> | No limit on accounts or servers |

[Licensing](/docs/licensing) has the full comparison, and the comparison pages describe how EmailEngine differs from the managed services [Nylas](/docs/comparison/emailengine-vs-nylas) and [Unipile](/docs/comparison/emailengine-vs-unipile).

## See Also

- [AI agent reference](/docs/reference/llm-context) - The API surface in one page, for coding assistants
- [OpenAPI specification](/docs/api-reference/openapi-spec) - The machine-readable API description
- [Quick reference](/docs/reference/quick-reference) - Endpoints, settings and codes at a glance
- [Security FAQ](/docs/support/security-faq) - How credentials are stored and protected
