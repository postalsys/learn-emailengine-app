---
title: IMAP API - REST API Wrapper for IMAP Protocol
sidebar_label: REST API Wrapper for IMAP Protocol
description: Access any IMAP mailbox through a REST API. EmailEngine turns IMAP protocol operations into HTTP requests and pushes mailbox changes as webhooks.
sidebar_position: 99
slug: /imap-api
keywords:
  - IMAP API
  - IMAP REST API
  - IMAP wrapper
  - IMAP to REST
  - IMAP HTTP API
  - IMAP integration
displayed_sidebar: docsSidebar
---

# IMAP API - REST Interface for IMAP Mailboxes

EmailEngine provides a **REST API for IMAP mailboxes**, so an application does not have to implement the IMAP protocol itself.

## Why Use an IMAP API?

Working with IMAP directly requires:

- **Persistent TCP connections** - Managing long-lived socket connections
- **Protocol state machines** - Handling IMAP command sequences and states
- **IDLE implementation** - Maintaining connections for real-time updates
- **Provider quirks** - Dealing with non-standard implementations
- **Connection pooling** - Efficiently managing multiple mailbox connections
- **Error recovery** - Handling disconnections and reconnections

EmailEngine takes all of this on and exposes the mailbox through REST endpoints and webhook notifications.

## IMAP API Operations

### List Mailboxes

Get all folders/mailboxes in an account:

```bash
curl "https://emailengine.example.com/v1/account/user123/mailboxes?counters=true" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN"
```

Response, shortened:

```json
{
  "mailboxes": [
    {"path": "INBOX", "specialUse": "\\Inbox", "status": {"messages": 1523, "unseen": 12}},
    {"path": "Sent", "specialUse": "\\Sent", "status": {"messages": 892, "unseen": 0}},
    {"path": "Drafts", "specialUse": "\\Drafts", "status": {"messages": 3, "unseen": 0}}
  ]
}
```

Message counts come from `status`, and only when `counters=true` is set. Without it the folder tree is returned without per-folder counts, which is much cheaper on an account with many folders.

### List Messages

Retrieve messages from a mailbox:

```bash
curl "https://emailengine.example.com/v1/account/user123/messages?path=INBOX&page=0&pageSize=20" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN"
```

Response, shortened:

```json
{
  "messages": [
    {
      "id": "AAAAAQAACnA",
      "uid": 1234,
      "date": "2025-01-15T10:30:00Z",
      "subject": "Meeting tomorrow",
      "from": {"address": "sender@example.com", "name": "John Doe"},
      "flags": ["\\Seen"]
    }
  ],
  "total": 1523,
  "page": 0,
  "pages": 77
}
```

### Get Message Content

Fetch a message with its body and attachment list. Body content is left out unless `textType` asks for it, because fetching it costs a round trip to the mail server:

```bash
curl "https://emailengine.example.com/v1/account/user123/message/AAAAAQAACnA?textType=*" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN"
```

Response, shortened:

```json
{
  "id": "AAAAAQAACnA",
  "subject": "Meeting tomorrow",
  "from": {"address": "sender@example.com", "name": "John Doe"},
  "to": [{"address": "you@example.com"}],
  "date": "2025-01-15T10:30:00Z",
  "text": {
    "plain": "Hi, let's meet tomorrow at 2pm.",
    "html": "<p>Hi, let's meet tomorrow at 2pm.</p>"
  },
  "attachments": [
    {
      "id": "AAAAAQAACnAy",
      "filename": "agenda.pdf",
      "contentType": "application/pdf",
      "encodedSize": 45231
    }
  ]
}
```

### Search Messages

Search using IMAP search criteria. The search terms go in the request body, so this is a POST:

```bash
curl -X POST "https://emailengine.example.com/v1/account/user123/search?path=INBOX" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{ "search": { "from": "john@example.com", "subject": "invoice" } }'
```

Or search the message body:

```bash
curl -X POST "https://emailengine.example.com/v1/account/user123/search?path=INBOX" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{ "search": { "body": "quarterly report" } }'
```

### Move Messages

Move a message to another folder:

```bash
curl -X PUT "https://emailengine.example.com/v1/account/user123/message/AAAAAQAACnA/move" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{ "path": "Archive" }'
```

### Update Flags

Mark messages as read, flagged, etc:

```bash
curl -X PUT "https://emailengine.example.com/v1/account/user123/message/AAAAAQAACnA" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{ "flags": { "add": ["\\Seen"], "delete": ["\\Flagged"] } }'
```

### Delete Messages

Move to trash or permanently delete:

```bash
curl -X DELETE "https://emailengine.example.com/v1/account/user123/message/AAAAAQAACnA" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN"
```

### Download Attachments

```bash
curl "https://emailengine.example.com/v1/account/user123/attachment/AAAAAQAACnAy" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -o agenda.pdf
```

## Real-Time Updates via Webhooks

EmailEngine keeps an IMAP IDLE connection open for each account and posts a webhook when a message arrives, changes or is deleted.

### New Message Webhook

```json
{
  "event": "messageNew",
  "account": "my-account",
  "path": "INBOX",
  "data": {
    "id": "AAAAAQAACnB",
    "uid": 1235,
    "subject": "New inquiry",
    "from": {"address": "prospect@example.com"}
  }
}
```

### Message Updated Webhook

```json
{
  "event": "messageUpdated",
  "account": "my-account",
  "path": "INBOX",
  "data": {
    "id": "AAAAAQAACnA",
    "uid": 1234,
    "changes": {
      "flags": {
        "added": ["\\Seen"],
        "value": ["\\Seen"]
      }
    }
  }
}
```

### Message Deleted Webhook

```json
{
  "event": "messageDeleted",
  "account": "my-account",
  "path": "INBOX",
  "data": {
    "id": "AAAAAQAACnA",
    "uid": 1234
  }
}
```

The folder is reported in the top-level `path` field of every message event, next to `account`, and the payloads above are trimmed: each one also carries `serviceUrl` and `date`.

[Full webhooks documentation →](/docs/webhooks/overview)

## Supported IMAP Providers

EmailEngine works with any IMAP server:

| Provider | Authentication | Notes |
|----------|---------------|-------|
| **Gmail** | OAuth2 or App Password | Full support including labels |
| **Google Workspace** | OAuth2 | Domain-wide delegation available |
| **Microsoft 365** | OAuth2 | Or use Microsoft Graph API |
| **Outlook.com** | OAuth2 | Consumer accounts |
| **Yahoo Mail** | App Password | Including AOL and Verizon; native threading via the OBJECTID extension |
| **FastMail** | App Password | Full IMAP support |
| **Proton Mail** | Via Bridge | Requires the Proton Mail Bridge |
| **Zoho Mail** | App Password | IMAP enabled accounts |
| **Custom IMAP** | User/Password or OAuth2 | Any standard IMAP server |

## Performance Considerations

### Data Fetching

EmailEngine fetches message content on-demand from the IMAP server:

- **Message index** (UIDs, flags, folder listing) - Kept in Redis, so changes can be detected and reported
- **Listings and headers** - Fetched from the IMAP server when a page of messages is requested
- **Body content** - Fetched from IMAP when requested
- **Attachments** - Streamed from the IMAP server

This means:

- A read costs a round trip to the mail server, so it is slower than a service that answers from a synced copy
- No message content is stored on your servers beyond queued outbound mail and pending webhook payloads
- Every answer reflects the current state of the mailbox

### Connection Handling

- One IMAP connection per registered account, plus one for each configured [sub-connection](/docs/accounts/managing-accounts#enable-sub-connections)
- IDLE on the watched folder for real-time updates
- Reconnection with backoff after a dropped connection

## Get Started

The [Quick Start](/docs/getting-started/quick-start) installs EmailEngine with Docker, registers an IMAP account and shows the first message and webhook. [IMAP and SMTP accounts](/docs/accounts/imap-smtp) lists every connection setting.

## Alternative: Native Provider APIs

For Gmail and Microsoft 365, EmailEngine also supports native APIs:

- **Gmail API** - Direct Google API integration with Pub/Sub
- **Microsoft Graph API** - Native Microsoft 365 integration

They are bounded by the quotas of those APIs instead of the connection limits of an IMAP server. Microsoft Graph also returns thread IDs, which the Microsoft 365 IMAP server does not.

The same account can also expose calendars, contacts and tasks: through Microsoft Graph or the Google APIs for those providers, and through CalDAV and CardDAV for other servers. See [Calendars and Contacts](/docs/calendars-contacts).

[Gmail API setup →](/docs/accounts/gmail/gmail-api) | [Microsoft Graph setup →](/docs/accounts/microsoft-365/outlook-365)

## See Also

- [IMAP and SMTP accounts](/docs/accounts/imap-smtp) - Every connection setting, including TLS and autodiscovery
- [Messages API](/docs/api-reference/messages-api) - The full read and modify surface
- [Searching messages](/docs/receiving/searching) - What the search terms mean and which ones the server runs
- [Email API](/docs/email-api) - The same API described from the application side
- [Licensing](/docs/licensing) - Trial terms and what a production license covers
