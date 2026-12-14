---
title: Webhook Events Reference
description: Every webhook event EmailEngine sends, the shape they share, and what each one carries
sidebar_position: 1
---

# Webhook Events Reference

Every webhook event EmailEngine sends, in one place: the envelope they share, a summary of each event with its key `data` fields and a compact example, and the conditions under which optional fields appear. Each event has its own page under [Webhooks](/docs/webhooks/overview) with the full field-by-field schema and handler examples; this page is the lookup table that points to them.

## Event Structure

All webhook events share this envelope:

```json
{
  "serviceUrl": "https://emailengine.example.com",
  "event": "messageNew",
  "account": "user@example.com",
  "path": "INBOX",
  "specialUse": "\\Inbox",
  "date": "2025-01-15T10:30:00.000Z",
  "data": {}
}
```

| Field | Type | Description |
|-------|------|-------------|
| `serviceUrl` | string | Base URL of the EmailEngine instance that generated the event |
| `event` | string | Event name, one of the names in the [complete event list](#complete-event-list) |
| `account` | string | Account the event belongs to |
| `date` | string | When the event was generated (ISO 8601) |
| `data` | object | Event-specific payload |
| `path` | string, optional | Mailbox path, on message and mailbox events |
| `specialUse` | string, optional | Special-use flag of that mailbox, such as `\Inbox` or `\Sent`, when the server reports one |

The event ID is **not** in the body. It is sent as the `X-EE-Wh-Event-Id` header, and every retry of the same event carries the same ID, so deduplicate on the header. The full header set, including the `X-EE-Wh-Signature` HMAC and how to verify it, is documented under [Webhook HTTP headers](/docs/webhooks/overview#webhook-http-headers) and [Verify webhook authenticity](/docs/webhooks/overview#verify-webhook-authenticity). The deprecated filter and map functions of a [webhook route](/docs/webhooks/webhook-routing) see two more fields on the payload they are given, `eventId` and `_route`; neither is in a delivered body. A route whose event filter delivers selected `fields` or a template sends the header only when it names `eventId` there; see [Choosing what to send](/docs/webhooks/webhook-routing#choosing-what-to-send).

## Account Events

### accountAdded

A new account was registered with EmailEngine.

```json
{
  "serviceUrl": "https://emailengine.example.com",
  "event": "accountAdded",
  "account": "user@example.com",
  "date": "2025-01-15T10:30:00.000Z",
  "data": {
    "account": "user@example.com"
  }
}
```

`data.account` is the only field. Query `GET /v1/account/{account}` for the name, address and state. Full schema: [accountAdded](/docs/webhooks/accountadded).

### accountDeleted

An account was removed from EmailEngine.

```json
{
  "serviceUrl": "https://emailengine.example.com",
  "event": "accountDeleted",
  "account": "user@example.com",
  "date": "2025-01-15T10:30:00.000Z",
  "data": {
    "account": "user@example.com"
  }
}
```

Full schema: [accountDeleted](/docs/webhooks/accountdeleted).

### accountInitialized

The account connected and completed its first mailbox sync.

```json
{
  "serviceUrl": "https://emailengine.example.com",
  "event": "accountInitialized",
  "account": "user@example.com",
  "date": "2025-01-15T10:30:00.000Z",
  "data": {
    "initialized": true
  }
}
```

`data.initialized` is always `true`. Full schema: [accountInitialized](/docs/webhooks/accountinitialized).

### authenticationError

EmailEngine failed to authenticate the account, against the mail server or the OAuth2 token endpoint.

```json
{
  "serviceUrl": "https://emailengine.example.com",
  "event": "authenticationError",
  "account": "user@example.com",
  "date": "2025-01-15T10:30:00.000Z",
  "data": {
    "response": "Invalid credentials (Failure)",
    "serverResponseCode": "AUTHENTICATIONFAILED"
  }
}
```

Key fields: `data.response` (the server's text), `data.serverResponseCode` (optional, for example `AUTHENTICATIONFAILED`, or `OauthRenewError` and `TokenGenerationError` for OAuth2 accounts), `data.tokenRequest` (optional, details of a failed OAuth2 token refresh). Sent again, with the same event name, when repeated failures make the [authentication-failure safety net](/docs/configuration/environment-variables#max-imap-auth-failure-time) switch syncing off for the account. Full schema: [authenticationError](/docs/webhooks/authenticationerror).

### authenticationSuccess

The account authenticated successfully.

```json
{
  "serviceUrl": "https://emailengine.example.com",
  "event": "authenticationSuccess",
  "account": "user@example.com",
  "date": "2025-01-15T10:30:00.000Z",
  "data": {
    "user": "user@example.com"
  }
}
```

`data.user` is the login that succeeded. Sent after a successful login that follows an `authenticationError`, or on the first login of a new account. Since EmailEngine 2.80.0 a recovery from `connectError` does not send it; watch the account state or `GET /v1/changes` for that. Full schema: [authenticationSuccess](/docs/webhooks/authenticationsuccess).

### connectError

EmailEngine could not establish a connection to the mail server, or could not complete a login for a reason other than a refused credential. Since 2.80.1 an IMAP `NO` carrying an RFC 5530 `UNAVAILABLE`, `SERVERBUG`, `INUSE` or `LIMIT` code, and Exchange Online's "User is authenticated but not connected.", take this path rather than `authenticationError`. Since 2.80.0 MS Graph accounts send it with `serverResponseCode: "SubscriptionSetupError"` when the change subscription cannot be created or renewed.

```json
{
  "serviceUrl": "https://emailengine.example.com",
  "event": "connectError",
  "account": "user@example.com",
  "date": "2025-01-15T10:30:00.000Z",
  "data": {
    "response": "connect ECONNREFUSED 192.168.1.100:993",
    "serverResponseCode": "ECONNREFUSED"
  }
}
```

Key fields: `data.response`, `data.serverResponseCode` (optional, for example `ECONNREFUSED`, `ETIMEDOUT`, `ENOTFOUND`, an RFC 5530 code such as `UNAVAILABLE`, `ETokenRefresh` or `HTTPRequestError` for an unreachable token endpoint or authentication server, or `SubscriptionSetupError`). Full schema: [connectError](/docs/webhooks/connecterror).

## Message Events

### messageNew

A message was found in a folder that was not there before. IMAP does not distinguish an arriving message from one moved, copied or uploaded into the folder, so all of those trigger it. `inboxNewOnly` limits it to the Inbox.

```json
{
  "serviceUrl": "https://emailengine.example.com",
  "event": "messageNew",
  "account": "user@example.com",
  "path": "INBOX",
  "specialUse": "\\Inbox",
  "date": "2025-01-15T10:30:00.000Z",
  "data": {
    "id": "AAAABAABNc",
    "uid": 12345,
    "path": "INBOX",
    "emailId": "abc123",
    "threadId": "thread_xyz",
    "date": "2025-01-15T10:25:00.000Z",
    "flags": [],
    "unseen": true,
    "flagged": false,
    "answered": false,
    "draft": false,
    "size": 8271,
    "subject": "Important Message",
    "from": {
      "name": "John Doe",
      "address": "john@example.com"
    },
    "to": [
      {
        "name": "Jane Smith",
        "address": "jane@example.com"
      }
    ],
    "messageId": "<abc123@example.com>",
    "text": {
      "id": "text_123",
      "encodedSize": {
        "plain": 1535,
        "html": 1630
      },
      "plain": "Message content...",
      "html": "<p>Message content...</p>",
      "hasMore": false
    },
    "attachments": [
      {
        "id": "att_456",
        "contentType": "application/pdf",
        "filename": "document.pdf",
        "encodedSize": 52341
      }
    ],
    "messageSpecialUse": "\\Inbox",
    "seemsLikeNew": true
  }
}
```

Key fields: `data.id` (the message ID for API calls), `data.uid`, `data.emailId` and `data.threadId` (when the server provides them), `data.date`, `data.flags`, `data.unseen`, `data.subject`, the address fields `from`, `sender`, `replyTo`, `to`, `cc`, `bcc`, `data.messageId`, `data.inReplyTo`, `data.text` (with `notifyText`), `data.attachments` (with `notifyAttachments`), `data.headers` (with `notifyHeaders`), `data.labels` and `data.category` (Gmail), `data.messageSpecialUse`, `data.seemsLikeNew`, `data.isAutoReply`, `data.isBounce`, `data.isComplaint` and `data.relatedMessageId`, `data.deliveryReport` (a DSN reporting a delivery or a delay), `data.summary` (AI processing). The conditions are summarized under [Conditional fields](#conditional-fields). Full schema: [messageNew](/docs/webhooks/messagenew).

### messageDeleted

A message previously present in a folder is no longer there, whether it was deleted or moved.

```json
{
  "serviceUrl": "https://emailengine.example.com",
  "event": "messageDeleted",
  "account": "user@example.com",
  "path": "INBOX",
  "specialUse": "\\Inbox",
  "date": "2025-01-15T10:30:00.000Z",
  "data": {
    "id": "AAAABAABNc",
    "uid": 12345
  }
}
```

For IMAP accounts `data` holds only `id` and `uid`. Gmail API and Microsoft Graph accounts add provider fields such as `threadId` and the last known `labels`. Full schema: [messageDeleted](/docs/webhooks/messagedeleted).

### messageUpdated

Flags or labels of a message changed.

```json
{
  "serviceUrl": "https://emailengine.example.com",
  "event": "messageUpdated",
  "account": "user@example.com",
  "path": "INBOX",
  "specialUse": "\\Inbox",
  "date": "2025-01-15T10:30:00.000Z",
  "data": {
    "id": "AAAABAABNc",
    "uid": 12345,
    "changes": {
      "flags": {
        "added": ["\\Seen"],
        "removed": [],
        "value": ["\\Seen", "\\Flagged"]
      }
    }
  }
}
```

Key fields: `data.changes.flags` and, on Gmail, `data.changes.labels`, each with `added`, `removed` and the full current `value`. Full schema: [messageUpdated](/docs/webhooks/messageupdated).

### messageMissing

A message EmailEngine expected to find could not be fetched after several retries, which points at a syncing problem.

```json
{
  "serviceUrl": "https://emailengine.example.com",
  "event": "messageMissing",
  "account": "user@example.com",
  "path": "INBOX",
  "specialUse": "\\Inbox",
  "date": "2025-01-15T10:30:00.000Z",
  "data": {
    "id": "AAAABAABNc",
    "uid": 12345,
    "missingRetries": 5,
    "missingDelay": 12450
  }
}
```

Key fields: `data.id`, `data.uid`, `data.missingRetries` (fetch attempts made), `data.missingDelay` (milliseconds spent retrying). Full schema: [messageMissing](/docs/webhooks/messagemissing).

## Mailbox Events

### mailboxNew

A folder was found that was not there before.

```json
{
  "serviceUrl": "https://emailengine.example.com",
  "event": "mailboxNew",
  "account": "user@example.com",
  "date": "2025-01-15T10:30:00.000Z",
  "data": {
    "path": "Projects/2025",
    "name": "2025",
    "specialUse": false,
    "uidValidity": "1697551353"
  }
}
```

Key fields: `data.path`, `data.name`, `data.specialUse` (a flag such as `\Sent`, or `false`), `data.uidValidity` (a string). Full schema: [mailboxNew](/docs/webhooks/mailboxnew).

### mailboxDeleted

A previously present folder is no longer found.

```json
{
  "serviceUrl": "https://emailengine.example.com",
  "event": "mailboxDeleted",
  "account": "user@example.com",
  "date": "2025-01-15T10:30:00.000Z",
  "data": {
    "path": "Old/Archive",
    "name": "Archive",
    "specialUse": false
  }
}
```

Full schema: [mailboxDeleted](/docs/webhooks/mailboxdeleted).

### mailboxReset

The message IDs stored for a folder stopped being usable: the server reported a different UIDVALIDITY (`reason: "uidValidityChange"`) or EmailEngine had to rebuild its own index for the folder (`reason: "syncStateLost"`). Refetch the folder; every stored ID for it is now invalid.

```json
{
  "serviceUrl": "https://emailengine.example.com",
  "event": "mailboxReset",
  "account": "user@example.com",
  "date": "2025-01-15T10:30:00.000Z",
  "data": {
    "path": "INBOX",
    "name": "INBOX",
    "specialUse": "\\Inbox",
    "uidValidity": "1234567899",
    "prevUidValidity": "1234567890",
    "reason": "uidValidityChange"
  }
}
```

Key fields: `data.path`, `data.uidValidity`, `data.prevUidValidity` (both strings), `data.reason`. Full schema: [mailboxReset](/docs/webhooks/mailboxreset).

## Sending Events

### messageSent

A queued message was accepted by the outgoing mail server. Acceptance is not delivery; a later bounce arrives as `messageBounce`.

```json
{
  "serviceUrl": "https://emailengine.example.com",
  "event": "messageSent",
  "account": "user@example.com",
  "date": "2025-01-15T10:30:00.000Z",
  "data": {
    "messageId": "<abc123@example.com>",
    "response": "250 2.0.0 Ok: queued as ABC123",
    "queueId": "queue_456",
    "envelope": {
      "from": "sender@example.com",
      "to": ["recipient@example.com"]
    }
  }
}
```

Key fields: `data.messageId` (the final Message-ID; `data.originalMessageId` is added when the server rewrote it, as Amazon SES, AWS WorkMail and Microsoft Graph do), `data.response`, `data.queueId`, `data.envelope.from` and `data.envelope.to`, `data.networkRouting` (optional). There is no `to`, `subject` or `gateway` field; correlate on `queueId`. Full schema: [messageSent](/docs/webhooks/messagesent).

### messageDeliveryError

One delivery attempt failed. EmailEngine retries, and sends one of these per failed attempt.

```json
{
  "serviceUrl": "https://emailengine.example.com",
  "event": "messageDeliveryError",
  "account": "user@example.com",
  "date": "2025-01-15T10:30:00.000Z",
  "data": {
    "queueId": "queue_456",
    "envelope": {
      "from": "sender@example.com",
      "to": ["invalid@example.com"]
    },
    "messageId": "<abc123@example.com>",
    "error": "Recipient address rejected: User unknown",
    "errorCode": "EPROTOCOL",
    "smtpResponse": "550 5.1.1 <invalid@example.com>: Recipient address rejected: User unknown",
    "smtpResponseCode": 550,
    "smtpCommand": "RCPT TO",
    "job": {
      "id": "42",
      "attemptsMade": 1,
      "attempts": 10,
      "nextAttempt": "2025-01-15T10:07:45.465Z"
    }
  }
}
```

Key fields: `data.error`, `data.errorCode`, `data.smtpResponse`, `data.smtpResponseCode`, `data.smtpCommand`, `data.job` (`attemptsMade`, `attempts`, `nextAttempt`). Full schema: [messageDeliveryError](/docs/webhooks/messagedeliveryerror).

### messageFailed

Every delivery attempt failed and the message was abandoned.

```json
{
  "serviceUrl": "https://emailengine.example.com",
  "event": "messageFailed",
  "account": "user@example.com",
  "date": "2025-01-15T10:30:00.000Z",
  "data": {
    "messageId": "<abc123@example.com>",
    "queueId": "queue_456",
    "error": "Error: Invalid login: 535 5.7.8 Error: authentication failed"
  }
}
```

Key fields: `data.messageId`, `data.queueId`, `data.error` (first line of the error of the first failed attempt), `data.networkRouting` (SMTP submissions). Full schema: [messageFailed](/docs/webhooks/messagefailed).

### messageBounce

A bounce (delivery status notification) for a sent message arrived in the mailbox. One event per bounced recipient.

```json
{
  "serviceUrl": "https://emailengine.example.com",
  "event": "messageBounce",
  "account": "user@example.com",
  "date": "2025-01-15T10:30:00.000Z",
  "data": {
    "bounceMessage": "AAAAAQAABWw",
    "recipient": "bounced@example.com",
    "action": "failed",
    "response": {
      "source": "smtp",
      "message": "550 5.1.1 <bounced@example.com>: Recipient address rejected: User unknown",
      "status": "5.1.1",
      "category": "user_unknown",
      "recommendedAction": "remove"
    },
    "mta": "mx.example.com",
    "messageId": "<abc123@example.com>"
  }
}
```

Key fields: `data.bounceMessage` (the ID of the bounce message itself), `data.recipient`, `data.action` (`failed`, `delayed`, `delivered`, `relayed`, `expanded`), `data.response` (`status`, `category`, `recommendedAction`, and `blocklist` or `retryAfter` when detected), `data.messageId` (the bounced message), `data.messageHeaders`. There is no `bounceType` field: `action` and `response.status` say whether the failure is permanent. The bounce categories and recommended actions are listed on the event page. Full schema: [messageBounce](/docs/webhooks/messagebounce).

### messageComplaint

An abuse report (ARF feedback loop complaint) arrived in the mailbox, meaning a recipient marked a sent message as spam.

```json
{
  "serviceUrl": "https://emailengine.example.com",
  "event": "messageComplaint",
  "account": "user@example.com",
  "date": "2025-01-15T10:30:00.000Z",
  "data": {
    "complaintMessage": "AAAAAQAABvE",
    "arf": {
      "source": "Hotmail",
      "feedbackType": "abuse",
      "originalRcptTo": ["recipient@hotmail.co.uk"],
      "arrivalDate": "2021-10-22T13:04:36.017Z"
    },
    "headers": {
      "messageId": "<abc123@example.com>",
      "from": "sender@example.com",
      "to": ["recipient@hotmail.co.uk"],
      "subject": "Newsletter"
    }
  }
}
```

Key fields: `data.complaintMessage`, `data.arf` (`source`, `feedbackType`, `originalRcptTo`, `arrivalDate`, `sourceIp`, `userAgent`), `data.headers` of the complained-about message (coverage depends on the reporting provider). Full schema: [messageComplaint](/docs/webhooks/messagecomplaint).

## Tracking Events

Require `trackOpens` or `trackClicks` to be enabled, instance-wide or per submission. Both are prone to false positives from clients and security scanners that prefetch images and links. Requests from Google's published crawler address ranges and from hosts whose reverse DNS is under `barracuda.com` or `spfbl.net` are recognized as automated and produce no event.

### trackOpen

The tracking pixel of a sent message was requested.

```json
{
  "serviceUrl": "https://emailengine.example.com",
  "event": "trackOpen",
  "account": "user@example.com",
  "date": "2025-01-15T10:30:00.000Z",
  "data": {
    "messageId": "<abc123@example.com>",
    "remoteAddress": "203.0.113.45",
    "userAgent": "Mozilla/5.0"
  }
}
```

Key fields: `data.messageId`, `data.remoteAddress`, `data.userAgent`. Full schema: [trackOpen](/docs/webhooks/trackopen).

### trackClick

A rewritten link in a sent message was followed.

```json
{
  "serviceUrl": "https://emailengine.example.com",
  "event": "trackClick",
  "account": "user@example.com",
  "date": "2025-01-15T10:30:00.000Z",
  "data": {
    "messageId": "<abc123@example.com>",
    "url": "https://example.com/page",
    "remoteAddress": "203.0.113.45",
    "userAgent": "Mozilla/5.0"
  }
}
```

Key fields: `data.messageId`, `data.url` (the original destination), `data.remoteAddress`, `data.userAgent`. Full schema: [trackClick](/docs/webhooks/trackclick).

## List Management Events

### listUnsubscribe

A recipient used the unsubscribe link EmailEngine added to a message sent with `listId`, or their mail client issued a one-click unsubscribe request (RFC 8058).

```json
{
  "serviceUrl": "https://emailengine.example.com",
  "event": "listUnsubscribe",
  "account": "user@example.com",
  "date": "2025-01-15T10:30:00.000Z",
  "data": {
    "recipient": "recipient@example.com",
    "messageId": "<abc123@example.com>",
    "listId": "my-newsletter-list",
    "remoteAddress": "203.0.113.45",
    "userAgent": "Mozilla/5.0"
  }
}
```

Key fields: `data.recipient`, `data.messageId`, `data.listId`, `data.remoteAddress`, `data.userAgent`. Full schema: [listUnsubscribe](/docs/webhooks/listunsubscribe).

### listSubscribe

A recipient re-subscribed to a list after unsubscribing.

```json
{
  "serviceUrl": "https://emailengine.example.com",
  "event": "listSubscribe",
  "account": "user@example.com",
  "date": "2025-01-15T10:30:00.000Z",
  "data": {
    "recipient": "recipient@example.com",
    "listId": "my-newsletter-list",
    "remoteAddress": "203.0.113.45",
    "userAgent": "Mozilla/5.0"
  }
}
```

Full schema: [listSubscribe](/docs/webhooks/listsubscribe).

## Export Events

Sent by [mailbox exports](/docs/receiving/exporting).

### exportCompleted

An export finished and its file is ready to download.

```json
{
  "serviceUrl": "https://emailengine.example.com",
  "event": "exportCompleted",
  "account": "user@example.com",
  "date": "2025-01-15T10:35:00.000Z",
  "data": {
    "exportId": "exp_abc123def456abc123def456",
    "folders": ["INBOX", "Sent"],
    "startDate": "2024-01-01T00:00:00.000Z",
    "endDate": "2024-12-31T23:59:59.000Z",
    "messagesExported": 450,
    "messagesSkipped": 5,
    "bytesWritten": 52428800,
    "duration": 15000,
    "expiresAt": "2025-01-16T10:30:00.000Z"
  }
}
```

Key fields: `data.exportId`, `data.folders`, `data.startDate`, `data.endDate`, `data.messagesExported`, `data.messagesSkipped`, `data.bytesWritten`, `data.duration` (ms), `data.expiresAt`. Full schema: [exportCompleted](/docs/webhooks/exportcompleted).

### exportFailed

An export stopped with an error. There is no resume; start a new export.

```json
{
  "serviceUrl": "https://emailengine.example.com",
  "event": "exportFailed",
  "account": "user@example.com",
  "date": "2025-01-15T10:30:00.000Z",
  "data": {
    "exportId": "exp_abc123def456abc123def456",
    "error": "Connection timeout",
    "errorCode": "ConnectionTimeout",
    "phase": "exporting",
    "messagesExported": 250,
    "messagesQueued": 1500
  }
}
```

Key fields: `data.exportId`, `data.error`, `data.errorCode` (optional), `data.phase` (`pending` before indexing started, `indexing`, `exporting`, or `unknown` when the export record could not be read), `data.messagesExported`, `data.messagesQueued`. Full schema: [exportFailed](/docs/webhooks/exportfailed).

## OAuth2 App Events

Events about an OAuth2 app rather than an account. Their `account` is `null`, and they go only to the global webhook URL and to webhook routes not bound to an account.

### oauthSecretExpiring

Since v2.96.0. The client secret of a Microsoft OAuth2 app expires within 30 days (`warning`), within 7 days (`danger`), or has expired (`expired`). Sent once per secret at each of the three.

```json
{
  "serviceUrl": "https://emailengine.example.com",
  "event": "oauthSecretExpiring",
  "account": null,
  "date": "2027-05-31T09:12:44.000Z",
  "data": {
    "app": "AAABhaBPHscAAAAH",
    "name": "Production Outlook",
    "provider": "outlook",
    "expiresAt": "2027-06-30T09:00:00.000Z",
    "daysLeft": 30,
    "level": "warning",
    "source": "graph"
  }
}
```

Key fields: `data.app`, `data.name`, `data.provider` (`outlook` or `outlookService`), `data.expiresAt`, `data.daysLeft`, `data.level` (`warning`, `danger`, `expired`), `data.source` (`graph` when read from Microsoft Entra, `manual` when entered by hand). Full schema: [oauthSecretExpiring](/docs/webhooks/oauthsecretexpiring).

## Calendars, Contacts and Tasks

Since v2.93.0, EmailEngine syncs the calendars, address books and task lists of the accounts that have them and sends these events when something changes at the provider. They are sent only while the calendar, contacts and tasks feature is on (`EENGINE_CALENDAR_CONTACTS_ENABLED`, on by default) and the account syncs that kind of data (`calendarSync`, `contactSync`, `taskSync` on the account). The first sync of a collection is silent, so connecting an account does not announce everything it already holds. None of these events carries a `path` or `specialUse`. Payload details and the per-provider behavior are in [Calendar, contact and task webhooks](/docs/calendars-contacts/webhooks).

| Event | Trigger | `data` |
|-------|---------|--------|
| `calendarEventNew` | A calendar event was created | The event, with `calendar` naming its calendar |
| `calendarEventUpdated` | A calendar event was changed | The event, with `calendar` |
| `calendarEventDeleted` | A calendar event, or one occurrence of a series, was deleted | `id` and `calendar`, plus `seriesId`, `uid`, `recurrenceId`, `title` and `start` when they were known |
| `calendarNew` | A calendar was added to the account | `calendar` and `name` |
| `calendarDeleted` | A calendar was removed from the account | `calendar` and `name` |
| `calendarReset` | The provider could not report changes for a calendar, so it was synced again from the start | `calendar` |
| `contactNew` | A contact was created | The contact, with `addressBook` |
| `contactUpdated` | A contact was changed | The contact, with `addressBook` |
| `contactDeleted` | A contact was deleted | `id` and `addressBook`, plus `name` when it was known |
| `addressBookNew` | An address book or contact group was added | `addressBook` and `name` |
| `addressBookDeleted` | An address book or contact group was removed | `addressBook` and `name` |
| `addressBookReset` | An address book was synced again from the start | `addressBook` |
| `taskNew` | A task was created | The task, with `taskList` |
| `taskUpdated` | A task was changed, completed or reopened | The task, with `taskList` |
| `taskDeleted` | A task was deleted | `id` and `taskList`, plus `title` when it was known |
| `taskListNew` | A task list was added to the account | `taskList` and `name` |
| `taskListDeleted` | A task list was removed from the account | `taskList` and `name` |
| `taskListReset` | A task list was synced again from the start | `taskList` |
| `accountScopesMissing` | Sync is enabled for the account, but its authorization does not include the access it needs | `feature`: `calendar`, `contacts` or `tasks` |
| `pimSyncError` | Sync of one kind of data stopped for the account, because its index grew past the `pimIndexLimit` setting | `feature`, `code` (`IndexLimitExceeded`) and `error` |

A `*Reset` event means previously stored ids for that collection may no longer match; read the collection again.

## Complete Event List

| Event | Category | Trigger |
|-------|----------|---------|
| `accountAdded` | Account | Account registered |
| `accountDeleted` | Account | Account removed |
| `accountInitialized` | Account | First sync completed |
| `authenticationError` | Account | Authentication failed |
| `authenticationSuccess` | Account | Authentication succeeded |
| `connectError` | Account | Connection to the mail server failed |
| `messageNew` | Message | Message found in a folder |
| `messageDeleted` | Message | Message no longer found in a folder |
| `messageUpdated` | Message | Flags or labels changed |
| `messageMissing` | Message | Expected message could not be fetched |
| `messageSent` | Sending | Queued message accepted by the mail server |
| `messageDeliveryError` | Sending | One SMTP delivery attempt failed, retried or not |
| `messageFailed` | Sending | All delivery attempts failed |
| `messageBounce` | Sending | Bounce received |
| `messageComplaint` | Sending | Abuse report received |
| `trackOpen` | Tracking | Tracking pixel requested |
| `trackClick` | Tracking | Tracked link followed |
| `listUnsubscribe` | List | Recipient unsubscribed |
| `listSubscribe` | List | Recipient re-subscribed |
| `mailboxNew` | Mailbox | Folder found |
| `mailboxDeleted` | Mailbox | Folder no longer found |
| `mailboxReset` | Mailbox | Stored message IDs for a folder are no longer valid |
| `exportCompleted` | Export | Export finished |
| `exportFailed` | Export | Export failed |
| `oauthSecretExpiring` | OAuth2 app | Client secret of a Microsoft OAuth2 app expires within 30 days, within 7 days, or has expired (since v2.96.0) |
| `calendarEventNew`, `calendarEventUpdated`, `calendarEventDeleted` | Calendar | Event created, changed or deleted |
| `calendarNew`, `calendarDeleted`, `calendarReset` | Calendar | Calendar added, removed or resynced |
| `contactNew`, `contactUpdated`, `contactDeleted` | Contacts | Contact created, changed or deleted |
| `addressBookNew`, `addressBookDeleted`, `addressBookReset` | Contacts | Address book added, removed or resynced |
| `taskNew`, `taskUpdated`, `taskDeleted` | Tasks | Task created, changed or deleted |
| `taskListNew`, `taskListDeleted`, `taskListReset` | Tasks | Task list added, removed or resynced |
| `accountScopesMissing` | Calendar, contacts and tasks | The account's authorization lacks the access sync needs |
| `pimSyncError` | Calendar, contacts and tasks | Sync stopped for the account |

The calendar, contacts and tasks events exist since v2.93.0 and only while that feature is on. A delivery from **Send test webhook** or `POST /v1/webhooks/test` carries the event name `test`, which is not in this list and cannot be subscribed to.

## Event Filtering

`webhookEvents` is an allowlist with no default: an event is delivered only if the list names it or contains `"*"`, so leaving it unset delivers nothing. [Webhook routes](/docs/webhooks/webhook-routing) carry their own filters and are not affected by it.

```json
{
  "webhooks": "https://your-app.com/webhook",
  "webhooksEnabled": true,
  "webhookEvents": ["messageNew", "messageSent", "messageDeliveryError"]
}
```

## Conditional Fields

Fields that appear only under a condition. The setting names are `POST /v1/settings` keys.

| Field | Appears when |
|-------|--------------|
| `data.text.plain`, `data.text.html`, `data.text.hasMore` | `notifyText` is on (it is by default), up to `notifyTextSize` bytes |
| `data.text.webSafe` | `notifyWebSafeHtml` is on; the HTML is then the [web-safe](/docs/receiving/web-safe-html) rendering |
| `data.attachments[]` | `notifyAttachments` is on; attachments over `notifyAttachmentSize` are skipped |
| `data.headers` | The header is named in `notifyHeaders` |
| `data.summary` | `generateEmailSummary` is on |
| `data.labels` | Gmail accounts (IMAP and API), and MS Graph accounts, where the array carries Outlook categories |
| `data.category` | Gmail accounts with `resolveGmailCategories` on |
| `data.emailId`, `data.threadId` | The server provides them: Gmail, MS Graph and IMAP servers with OBJECTID support |
| `data.cc`, `data.bcc`, `data.replyTo`, `data.sender`, `data.inReplyTo` | The message carries the header, and for `sender` and `replyTo`, only when they differ from `from` |
| `data.isAutoReply`, `data.isBounce`, `data.isComplaint` | Detected on the message. Bounces are checked in the Inbox and Junk folders, complaints in the Inbox |
| `data.relatedMessageId` | With `isBounce` or `isComplaint`, when the report names the original message |
| `data.deliveryReport` | The message is a delivery status notification reporting a delivery or a delay, in the Inbox |
| `data.seemsLikeNew` | `messageNew` only |
| `path`, `specialUse` (top level) | Message and mailbox events |

## Delivery and Retries

Webhooks are queued and delivered by the `notify` queue. A delivery counts as successful on any `2xx` response. Every other outcome, a `4xx` or `5xx` answer included, is retried up to 10 attempts in total, with exponential backoff starting at 5 seconds and 20% jitter; each attempt is capped at 30 seconds (`EENGINE_WEBHOOK_TIMEOUT`). After the last attempt the job stays in the queue's failed set, visible under **System** > **Queues** in the admin interface, and listed by `GET /v1/webhooks/failed`, from where it can be retried. Details, the two failures that are not retried, and the handler pattern this calls for are under [Delivery and retries](/docs/webhooks/overview#delivery-and-retries).

## See Also

- [Webhooks overview](/docs/webhooks/overview) - Setup, headers, signatures, retries and debugging
- [Webhook routing](/docs/webhooks/webhook-routing) - Different events to different endpoints, with their own filters
- [Low-code integrations](/docs/integrations/low-code) - Posting events to chat and automation services without code
- [Webhooks API](/docs/api-reference/webhooks-api) - Reading routes programmatically
- [Quick reference](/docs/reference/quick-reference) - The same events in one table with the API and settings summaries
