---
title: Email API - REST API for Email Integration
sidebar_label: REST API for Email Integration
description: Add email functionality to your app with EmailEngine's REST API. Send emails, receive webhooks, manage mailboxes. Self-hosted, priced by plan rather than per mailbox.
sidebar_position: 98
slug: /email-api
keywords:
  - email API
  - REST API for email
  - email integration API
  - send email API
  - receive email API
  - email webhook API
  - email API for developers
displayed_sidebar: docsSidebar
---

import Price from '@site/src/components/Price';

# Email API for Application Integration

EmailEngine exposes a **REST API for email integration**: sending, receiving and mailbox management for the accounts of your users, without implementing IMAP, SMTP or a provider API. It is self-hosted, so the examples address your own deployment at `emailengine.example.com`.

## Email API Features

### Send Emails via API

Send emails through any provider with one REST endpoint. EmailEngine handles the SMTP connection, OAuth2 authentication, retries, and delivery tracking.

```bash
curl -X POST "https://emailengine.example.com/v1/account/user123/submit" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "to": [{ "address": "user@example.com", "name": "John Doe" }],
    "subject": "Hello from EmailEngine",
    "html": "<p>Your message content</p>",
    "attachments": [
      { "filename": "hello.txt", "contentType": "text/plain", "content": "SGVsbG8gZnJvbSBFbWFpbEVuZ2luZQo=" }
    ]
  }'
```

`content` is base64 by default; the [Sending API](/docs/api-reference/sending-api#attachments) covers the other encodings and referencing an attachment from an existing message.

### Receive Emails in Real-Time

EmailEngine keeps a connection or a subscription open to each mailbox and posts a webhook to your application when a message arrives. The payload is shortened here:

```json
{
  "account": "support-inbox",
  "path": "INBOX",
  "event": "messageNew",
  "data": {
    "id": "AAAAAQAACnA",
    "uid": 1838,
    "unseen": true,
    "subject": "Re: Your inquiry",
    "from": { "name": "Jane Smith", "address": "client@example.com" },
    "to": [{ "name": "Support", "address": "support@yourapp.com" }]
  }
}
```

See [messageNew](/docs/webhooks/messagenew) for every field the event carries.

### Manage Email Accounts

Register and manage multiple email accounts through the API. Gmail, Microsoft 365, and any IMAP/SMTP provider are supported, with reconnection handled by EmailEngine.

```bash
curl -X POST "https://emailengine.example.com/v1/account" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "account": "support-inbox",
    "name": "Support Inbox",
    "email": "support@yourcompany.com",
    "imap": {
      "host": "imap.yourprovider.com",
      "port": 993,
      "secure": true,
      "auth": { "user": "support@yourcompany.com", "pass": "app-password" }
    },
    "smtp": {
      "host": "smtp.yourprovider.com",
      "port": 465,
      "secure": true,
      "auth": { "user": "support@yourcompany.com", "pass": "app-password" }
    }
  }'
```

### Search and Organize

Search messages, manage folders, update flags, and download attachments through the same REST API.

```bash
# Search a folder. The search terms go in the request body
curl -X POST "https://emailengine.example.com/v1/account/user123/search?path=INBOX" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{ "search": { "subject": "invoice", "from": "billing@" } }'

# List messages in a folder
curl "https://emailengine.example.com/v1/account/user123/messages?path=INBOX&page=0&pageSize=20" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN"

# Download an attachment
curl "https://emailengine.example.com/v1/account/user123/attachment/AAAAAQAACnAy" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -o invoice.pdf
```

## Supported Email Providers

EmailEngine works with any email service:

- **Gmail & Google Workspace** - OAuth2 or Gmail API
- **Microsoft 365 & Outlook.com** - OAuth2 or Microsoft Graph API
- **Yahoo Mail** - IMAP/SMTP with an app password
- **FastMail** - IMAP/SMTP with an app password
- **Proton Mail** - Via the Proton Mail Bridge
- **Any IMAP/SMTP server** - Standard protocol support

## API Capabilities

### Core Operations

- **Send emails** - Single emails, bulk sending, mail merge
- **Receive emails** - Webhooks and message listing
- **Search** - By sender, subject, body, date, flags and other headers
- **Attachments** - Upload, download, inline images
- **Threading** - Conversation tracking where the provider exposes it (Gmail, Microsoft Graph, Yahoo and AOL); see [provider support](/docs/sending/threading/provider-support)

### Account Management

- **OAuth2 flows** - Built-in authorization for Gmail and Microsoft
- **Connection handling** - Reconnection with backoff after a dropped connection
- **Multi-account** - One instance serves many accounts; see [performance tuning](/docs/advanced/performance-tuning) for sizing

### Sending Features

- **Bounce detection** - Automatic bounce and complaint handling
- **Delivery tracking** - Open and click tracking
- **Templates** - Mail merge with variable substitution
- **Scheduling** - Delayed sending

### Calendars, Contacts and Tasks

- **Calendars** - List calendars and read, create, change and delete events
- **Contacts and tasks** - The address books and task lists of the same account
- **Webhooks** - Events when a calendar event, contact or task changes

Microsoft 365 and Outlook accounts use Microsoft Graph, Google accounts the Google APIs, and other accounts CalDAV and CardDAV. See [Calendars and Contacts](/docs/calendars-contacts).

## Pricing

EmailEngine is priced by plan and not per mailbox. The Business plan<Price monthly /> has no limit on mailboxes, servers or API calls, Starter<Price tier="starter" monthly /> covers 25 accounts on each of up to 6 servers, and the Developer plan is free for development and testing. [Licensing](/docs/licensing#plans) compares the plans, and the comparisons with [Nylas](/docs/comparison/emailengine-vs-nylas) and [Unipile](/docs/comparison/emailengine-vs-unipile) cover the managed services that charge per account.

## Get Started

The [Quick Start](/docs/getting-started/quick-start) installs EmailEngine with Docker, connects a test mailbox, sends a message and receives it back as a webhook. To use an existing deployment, start from the [API reference](/docs/api-reference) and these pages:

- [Sending API](/docs/api-reference/sending-api) - The submit endpoint and its options
- [Messages API](/docs/api-reference/messages-api) - Listing, reading and changing messages
- [Accounts API](/docs/api-reference/accounts-api) - Registering and managing accounts
- [Webhooks API](/docs/api-reference/webhooks-api) - Configuring where events go

## See Also

- [Introduction](/docs/getting-started/introduction) - What EmailEngine is and how it fits an application
- [Quick Start](/docs/getting-started/quick-start) - From an empty machine to a sent and a received message
- [API Reference](/docs/api-reference) - Authentication, conventions, and error handling
- [IMAP API](/docs/imap-api) - The same API described from the IMAP side
- [Licensing](/docs/licensing) - Trial terms and what a production license covers
