---
title: Webhook Events Reference
description: Every webhook event EmailEngine sends, the shape they share, and what each one carries
sidebar_position: 1
---

# Webhook Events Reference

Every webhook event EmailEngine sends, in one place: the envelope they share, a summary of each event with its key `data` fields and a compact example, and the conditions under which optional fields appear. Each event has its own page under [Webhooks](/docs/webhooks/overview) with the full field-by-field schema and handler examples; this page is the lookup table that points to them. To find an event by name, start from the [complete event list](#complete-event-list).

## Event Structure

All webhook events share this envelope:

```json
{
  "serviceUrl": "https://emailengine.example.com",
  "event": "messageNew",
  "account": "user@example.com",
  "path": "INBOX",
  "specialUse": "\\Inbox",
  "date": "2026-12-15T10:24:18.412Z",
  "data": {}
}
```

| Field | Type | Description |
|-------|------|-------------|
| `serviceUrl` | string or null | Base URL of the EmailEngine instance that generated the event, `null` when the `serviceUrl` setting is empty |
| `event` | string | Event name, one of the names in the [complete event list](#complete-event-list) |
| `account` | string or null | Account the event belongs to. `null` only on [`oauthSecretExpiring`](#oauthsecretexpiring), which is about an OAuth2 app |
| `date` | string | When the event was generated (ISO 8601) |
| `data` | object | Event-specific payload |
| `path` | string, optional | Folder path, on the [message](#message-events) and [mailbox](#mailbox-events) events. Gmail API accounts always report `\All` |
| `specialUse` | string, optional | Special-use flag of that folder, such as `\Inbox` or `\Sent`, when it has one |

The order of the fields is not significant, and new fields can be added in any release, so ignore the ones you do not know.

The event ID is **not** in the body. It is sent as the `X-EE-Wh-Event-Id` header, and every retry of the same event carries the same ID, so deduplicate on the header. The full header set, including the `X-EE-Wh-Signature` HMAC and how to verify it, is documented under [Webhook HTTP headers](/docs/webhooks/overview#webhook-http-headers) and [Verify webhook authenticity](/docs/webhooks/overview#verify-webhook-authenticity). The deprecated filter and map functions of a [webhook route](/docs/webhooks/webhook-routing) see two more fields on the payload they are given, `eventId` and `_route`; neither is in a delivered body. A route whose event filter delivers selected `fields` or a template sends the header only when it names `eventId` there; see [Choosing what to send](/docs/webhooks/webhook-routing#choosing-what-to-send).

## Complete Event List

| Event | Category | Trigger |
|-------|----------|---------|
| [`accountAdded`](#accountadded) | Account | Account registered |
| [`accountDeleted`](#accountdeleted) | Account | Account removed |
| [`accountInitialized`](#accountinitialized) | Account | First sync completed |
| [`authenticationError`](#authenticationerror) | Account | Authentication failed |
| [`authenticationSuccess`](#authenticationsuccess) | Account | Authentication succeeded |
| [`connectError`](#connecterror) | Account | Connection to the mail server failed |
| [`messageNew`](#messagenew) | Message | Message found in a folder |
| [`messageDeleted`](#messagedeleted) | Message | Message no longer found in a folder |
| [`messageUpdated`](#messageupdated) | Message | Flags or labels changed |
| [`messageMissing`](#messagemissing) | Message | New message could not be fetched |
| [`messageSent`](#messagesent) | Sending | Queued message accepted by the mail server |
| [`messageDeliveryError`](#messagedeliveryerror) | Sending | One delivery attempt failed, retried or not |
| [`messageFailed`](#messagefailed) | Sending | EmailEngine gave up on the message |
| [`messageBounce`](#messagebounce) | Sending | Bounce received |
| [`messageComplaint`](#messagecomplaint) | Sending | Abuse report received |
| [`trackOpen`](#trackopen) | Tracking | Tracking pixel requested |
| [`trackClick`](#trackclick) | Tracking | Tracked link followed |
| [`listUnsubscribe`](#listunsubscribe) | List | Recipient unsubscribed |
| [`listSubscribe`](#listsubscribe) | List | Recipient re-subscribed |
| [`mailboxNew`](#mailboxnew) | Mailbox | Folder found |
| [`mailboxDeleted`](#mailboxdeleted) | Mailbox | Folder no longer found |
| [`mailboxReset`](#mailboxreset) | Mailbox | Stored message IDs for a folder are no longer valid |
| [`exportCompleted`](#exportcompleted) | Export | Export finished |
| [`exportFailed`](#exportfailed) | Export | Export failed |
| [`oauthSecretExpiring`](#oauthsecretexpiring) | OAuth2 app | Client secret of a Microsoft OAuth2 app expires within 30 days, within 7 days, or has expired (since v2.96.0) |
| `calendarEventNew`, `calendarEventUpdated`, `calendarEventDeleted` | Calendar | Event created, changed or deleted |
| `calendarNew`, `calendarDeleted`, `calendarReset` | Calendar | Calendar added, removed or resynced |
| `contactNew`, `contactUpdated`, `contactDeleted` | Contacts | Contact created, changed or deleted |
| `addressBookNew`, `addressBookDeleted`, `addressBookReset` | Contacts | Address book added, removed or resynced |
| `taskNew`, `taskUpdated`, `taskDeleted` | Tasks | Task created, changed or deleted |
| `taskListNew`, `taskListDeleted`, `taskListReset` | Tasks | Task list added, removed or resynced |
| `accountScopesMissing` | Calendar, contacts and tasks | The account's authorization lacks the access sync needs |
| `pimSyncError` | Calendar, contacts and tasks | Sync stopped for the account |

The calendar, contacts and tasks events exist since v2.93.0 and only while that feature is on, see [Calendars, Contacts and Tasks](#calendars-contacts-and-tasks).

A delivery from **Send test webhook** or [`POST /v1/webhooks/test`](/docs/api/post-v-1-webhooks-test) carries the event name `test` by default, which is not in this list and cannot be subscribed to. Since v2.97.0 it can send a sample of any event in this list instead. A sample names the placeholder account `sample-account` and has `"test": true` at the top level of the body, so that a receiver can tell it from a real event.

## Account Events

### accountAdded

A new account was registered with EmailEngine.

```json
{
  "serviceUrl": "https://emailengine.example.com",
  "event": "accountAdded",
  "account": "user@example.com",
  "date": "2026-12-15T10:24:18.412Z",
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
  "date": "2026-12-15T10:24:18.412Z",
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
  "date": "2026-12-15T10:24:18.412Z",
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
  "date": "2026-12-15T10:24:18.412Z",
  "data": {
    "response": "3 NO [AUTHENTICATIONFAILED] Invalid credentials (Failure)",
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
  "date": "2026-12-15T10:24:18.412Z",
  "data": {
    "user": "user@example.com"
  }
}
```

`data.user` is the login that succeeded. Sent after a successful login that follows an `authenticationError`, or on the first login of a new account. Since EmailEngine 2.80.0 a recovery from `connectError` does not send it; watch the account state or `GET /v1/changes` for that. Full schema: [authenticationSuccess](/docs/webhooks/authenticationsuccess).

### connectError

EmailEngine could not establish a connection to the mail server, or could not complete a login for a reason other than a refused credential. Since 2.80.1 an IMAP `NO` carrying an RFC 5530 `UNAVAILABLE`, `SERVERBUG`, `INUSE` or `LIMIT` code, and Exchange Online's "User is authenticated but not connected.", take this path rather than `authenticationError`. MS Graph accounts send it with `serverResponseCode: "SubscriptionSetupError"` when the change subscription cannot be created or renewed and the mailbox cannot be read without it.

```json
{
  "serviceUrl": "https://emailengine.example.com",
  "event": "connectError",
  "account": "user@example.com",
  "date": "2026-12-15T10:24:18.412Z",
  "data": {
    "response": "connect ECONNREFUSED 192.0.2.10:993",
    "serverResponseCode": "ECONNREFUSED"
  }
}
```

Key fields: `data.response`, `data.serverResponseCode` (optional, for example `ECONNREFUSED`, `CONNECT_TIMEOUT`, `ENOTFOUND`, an RFC 5530 code such as `UNAVAILABLE`, `ETokenRefresh` or `HTTPRequestError` for an unreachable token endpoint or authentication server, or `SubscriptionSetupError`). Full schema: [connectError](/docs/webhooks/connecterror).

## Message Events

### messageNew

A message was found in a folder that was not there before. IMAP does not distinguish an arriving message from one moved, copied or uploaded into the folder, so all of those trigger it; `data.seemsLikeNew` is `false` for a message the account has seen before. `inboxNewOnly` limits the default webhook to the Inbox.

```json
{
  "serviceUrl": "https://emailengine.example.com",
  "event": "messageNew",
  "account": "user@example.com",
  "path": "INBOX",
  "specialUse": "\\Inbox",
  "date": "2026-12-15T10:24:18.412Z",
  "data": {
    "id": "AAAADAAABy4",
    "uid": 1838,
    "path": "INBOX",
    "specialUse": "\\Inbox",
    "date": "2026-12-15T10:24:07.000Z",
    "flags": [],
    "unseen": true,
    "size": 85214,
    "subject": "Delivery date for order #10482",
    "from": {
      "name": "John Smith",
      "address": "john.smith@example.net"
    },
    "to": [
      {
        "name": "Jane Doe",
        "address": "jane.doe@example.com"
      }
    ],
    "attachments": [
      {
        "id": "AAAADAAABy4y",
        "contentType": "application/pdf",
        "encodedSize": 82940,
        "size": 60610,
        "embedded": false,
        "inline": false,
        "encodedInMessage": false,
        "filename": "quote-10482.pdf"
      }
    ],
    "messageId": "<d1f7c3a2-6b0e-4c55-9f3e-2a8b7c90e411@example.net>",
    "text": {
      "id": "AAAADAAABy6TkaMxLjGRozEuMpA",
      "encodedSize": {
        "plain": 78,
        "html": 98
      },
      "plain": "Hi Jane,\n\nCould you confirm the delivery date for order #10482?\n\nThanks,\nJohn\n",
      "html": "<p>Hi Jane,</p><p>Could you confirm the delivery date for order #10482?</p><p>Thanks,<br>John</p>\n",
      "hasMore": false
    },
    "messageSpecialUse": "\\Inbox",
    "seemsLikeNew": true
  }
}
```

| Fields | Content |
|--------|---------|
| `data.id`, `data.uid`, `data.emailId`, `data.threadId` | Identifiers. `id` is the message ID for API calls |
| `data.subject`, `data.date`, `data.messageId`, `data.inReplyTo`, and the addresses `from`, `sender`, `replyTo`, `to`, `cc`, `bcc` | The message headers |
| `data.flags`, `data.unseen`, `data.flagged`, `data.answered`, `data.draft`, `data.labels`, `data.category` | State. The booleans are present only when `true` |
| `data.text`, `data.attachments`, `data.headers`, `data.preview` | Content, as far as the `notify*` settings include it |
| `data.messageSpecialUse`, `data.seemsLikeNew` | Which folder role the message has, and whether it is new to the account |
| `data.isAutoReply`, `data.isBounce`, `data.isComplaint`, `data.relatedMessageId`, `data.deliveryReport` | What EmailEngine recognized the message as |
| `data.summary`, `data.calendarEvents`, `data.otp` | Extras that a setting switches on |

The conditions are summarized under [Conditional fields](#conditional-fields). Full schema: [messageNew](/docs/webhooks/messagenew).

### messageDeleted

A message previously present in a folder is no longer there, whether it was deleted or moved.

```json
{
  "serviceUrl": "https://emailengine.example.com",
  "event": "messageDeleted",
  "account": "user@example.com",
  "path": "INBOX",
  "specialUse": "\\Inbox",
  "date": "2026-12-15T10:24:18.412Z",
  "data": {
    "id": "AAAABAABNc",
    "uid": 12345
  }
}
```

For IMAP accounts `data` holds `id` and `uid`, and for MS Graph accounts only `id`. Gmail API accounts add `threadId` and the last known `flags`, `labels` and `category`. Full schema: [messageDeleted](/docs/webhooks/messagedeleted).

### messageUpdated

Flags or labels of a message changed.

```json
{
  "serviceUrl": "https://emailengine.example.com",
  "event": "messageUpdated",
  "account": "user@example.com",
  "path": "INBOX",
  "specialUse": "\\Inbox",
  "date": "2026-12-15T10:24:18.412Z",
  "data": {
    "id": "AAAABAABNc",
    "uid": 12345,
    "changes": {
      "flags": {
        "added": ["\\Seen"],
        "value": ["\\Seen", "\\Flagged"]
      }
    }
  }
}
```

Key fields: `data.changes.flags` and, on Gmail, `data.changes.labels`, each with the full current list as `value`, and with `added` and `deleted` when something was added or removed. MS Graph accounts report `value` only. Full schema: [messageUpdated](/docs/webhooks/messageupdated).

### messageMissing

A new message was reported but could not be fetched, usually because it was deleted or moved right after it arrived. It is sent in place of `messageNew`.

```json
{
  "serviceUrl": "https://emailengine.example.com",
  "event": "messageMissing",
  "account": "user@example.com",
  "path": "INBOX",
  "specialUse": "\\Inbox",
  "date": "2026-12-15T10:24:18.412Z",
  "data": {
    "id": "AAAABAABNc",
    "uid": 12345,
    "missingRetries": 3,
    "missingDelay": 5590
  }
}
```

Key fields: `data.id`, and on IMAP accounts `data.uid`, `data.missingRetries` (retries made) and `data.missingDelay` (milliseconds spent waiting between them). Full schema: [messageMissing](/docs/webhooks/messagemissing).

## Mailbox Events

Sent for IMAP accounts only.

### mailboxNew

A folder was found that was not there before.

```json
{
  "serviceUrl": "https://emailengine.example.com",
  "event": "mailboxNew",
  "account": "user@example.com",
  "path": "Projects/2026",
  "date": "2026-12-15T10:24:18.412Z",
  "data": {
    "path": "Projects/2026",
    "name": "2026",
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
  "path": "Old/Archive",
  "date": "2026-12-15T10:24:18.412Z",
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
  "path": "INBOX",
  "specialUse": "\\Inbox",
  "date": "2026-12-15T10:24:18.412Z",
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

Key fields: `data.path`, `data.uidValidity`, `data.prevUidValidity` (only with `uidValidityChange`), `data.reason`. Full schema: [mailboxReset](/docs/webhooks/mailboxreset).

## Sending Events

### messageSent

A queued message was accepted by the SMTP server, the Gmail API or the MS Graph API. Acceptance is not delivery; a later bounce arrives as `messageBounce`.

```json
{
  "serviceUrl": "https://emailengine.example.com",
  "event": "messageSent",
  "account": "user@example.com",
  "date": "2026-12-15T10:24:18.412Z",
  "data": {
    "messageId": "<abc123@example.com>",
    "response": "250 2.0.0 Ok: queued as ABC123",
    "queueId": "19b2104c1c5a7e3f0d2",
    "envelope": {
      "from": "sender@example.com",
      "to": ["recipient@example.com"]
    },
    "networkRouting": null
  }
}
```

Key fields: `data.messageId` (the final Message-ID), `data.originalMessageId` (the one EmailEngine generated, on Gmail API and MS Graph submissions, and on SMTP ones when Amazon SES or Microsoft 365 replaced it), `data.queueId`, `data.envelope.from` and `data.envelope.to`, and for SMTP submissions `data.response` and `data.networkRouting`. There is no `to`, `subject` or `gateway` field; correlate on `queueId`. Full schema: [messageSent](/docs/webhooks/messagesent).

### messageDeliveryError

One delivery attempt failed. It is sent for every failed attempt, whether or not the attempt is retried.

```json
{
  "serviceUrl": "https://emailengine.example.com",
  "event": "messageDeliveryError",
  "account": "user@example.com",
  "date": "2026-12-15T10:24:18.412Z",
  "data": {
    "queueId": "19b2104c1c5a7e3f0d2",
    "envelope": {
      "from": "sender@example.com",
      "to": ["recipient@example.com"]
    },
    "messageId": "<abc123@example.com>",
    "error": "Can't send mail - all recipients were rejected: 450 4.2.0 Greylisted, try again later",
    "errorCode": "EENVELOPE",
    "smtpResponse": "450 4.2.0 Greylisted, try again later",
    "smtpResponseCode": 450,
    "smtpCommand": "RCPT TO",
    "networkRouting": null,
    "job": {
      "id": "19b2104c1c5a7e3f0d2",
      "attemptsMade": 1,
      "attempts": 10,
      "nextAttempt": "2026-12-15T10:24:28.412Z"
    }
  }
}
```

Key fields: `data.error`, `data.errorCode`, `data.smtpResponse`, `data.smtpResponseCode`, `data.smtpCommand`, and `data.job` with `attemptsMade` (attempts completed before this one), `attempts` and `nextAttempt` (`false` when no attempt follows). Full schema: [messageDeliveryError](/docs/webhooks/messagedeliveryerror).

### messageFailed

EmailEngine gave up on the message: every attempt failed, or one failed permanently.

```json
{
  "serviceUrl": "https://emailengine.example.com",
  "event": "messageFailed",
  "account": "user@example.com",
  "date": "2026-12-15T10:24:18.412Z",
  "data": {
    "messageId": "<abc123@example.com>",
    "queueId": "19b2104c1c5a7e3f0d2",
    "error": "Error: Invalid login: 535 5.7.8 Error: authentication failed",
    "networkRouting": null
  }
}
```

Key fields: `data.messageId`, `data.queueId`, `data.error` (first line of the error of the first failed attempt), `data.networkRouting` (SMTP submissions). Full schema: [messageFailed](/docs/webhooks/messagefailed).

### messageBounce

A bounce for a sent message arrived in the Inbox or the Junk folder. One event per bounce message, for the first failed recipient it lists.

```json
{
  "serviceUrl": "https://emailengine.example.com",
  "event": "messageBounce",
  "account": "user@example.com",
  "date": "2026-12-15T10:24:18.412Z",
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
    "messageId": "<abc123@example.com>",
    "messageHeaders": null
  }
}
```

Key fields: `data.bounceMessage` (the ID of the bounce message itself), `data.recipient`, `data.action` (always `failed`), `data.response` (`status`, `category`, `recommendedAction`, and `blocklist` or `retryAfter` when detected), `data.messageId` (the bounced message), `data.messageHeaders` (`null` when the bounce did not include them). There is no `bounceType` field: `response.status` says whether the failure is permanent (`5.x.x`) or temporary (`4.x.x`). The bounce categories and recommended actions are listed on the event page. Full schema: [messageBounce](/docs/webhooks/messagebounce).

### messageComplaint

An abuse report (ARF feedback loop complaint) arrived in the Inbox, meaning a recipient marked a sent message as spam.

```json
{
  "serviceUrl": "https://emailengine.example.com",
  "event": "messageComplaint",
  "account": "user@example.com",
  "date": "2026-12-15T10:24:18.412Z",
  "data": {
    "complaintMessage": "AAAAAQAABvE",
    "arf": {
      "source": "Hotmail",
      "feedbackType": "abuse",
      "originalRcptTo": ["recipient@hotmail.com"],
      "arrivalDate": "2026-12-15T10:23:51.000Z"
    },
    "headers": {
      "messageId": "<abc123@example.com>",
      "from": "sender@example.com",
      "to": ["recipient@hotmail.com"],
      "subject": "Newsletter"
    }
  }
}
```

Key fields: `data.complaintMessage`, `data.arf` (`source`, `feedbackType`, `originalRcptTo`, `arrivalDate`, `sourceIp`, `userAgent`), `data.headers` of the complained-about message (coverage depends on the reporting provider). Full schema: [messageComplaint](/docs/webhooks/messagecomplaint).

## Tracking Events

Sent for messages submitted with `trackOpens` or `trackClicks` on, per submission or instance-wide. Both are prone to false positives from clients and security scanners that prefetch images and links. Requests from Google's published crawler address ranges and from hosts whose reverse DNS is under `barracuda.com` or `spfbl.net` are recognized as automated and produce no event.

### trackOpen

The tracking pixel of a sent message was requested.

```json
{
  "serviceUrl": "https://emailengine.example.com",
  "event": "trackOpen",
  "account": "user@example.com",
  "date": "2026-12-15T10:24:18.412Z",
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
  "date": "2026-12-15T10:24:18.412Z",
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
  "date": "2026-12-15T10:24:18.412Z",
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
  "date": "2026-12-15T10:24:18.412Z",
  "data": {
    "recipient": "recipient@example.com",
    "messageId": "<abc123@example.com>",
    "listId": "my-newsletter-list",
    "remoteAddress": "203.0.113.45",
    "userAgent": "Mozilla/5.0"
  }
}
```

The fields are those of `listUnsubscribe`. Full schema: [listSubscribe](/docs/webhooks/listsubscribe).

## Export Events

Sent by [mailbox exports](/docs/receiving/exporting).

### exportCompleted

An export finished and its file is ready to download.

```json
{
  "serviceUrl": "https://emailengine.example.com",
  "event": "exportCompleted",
  "account": "user@example.com",
  "date": "2026-12-15T10:35:00.000Z",
  "data": {
    "exportId": "exp_5f2c9a7be1d04386a2c7f0b9",
    "folders": ["INBOX", "\\Sent"],
    "startDate": "2026-11-15T00:00:00.000Z",
    "endDate": "2026-12-15T00:00:00.000Z",
    "messagesExported": 450,
    "messagesSkipped": 5,
    "bytesWritten": 52428800,
    "duration": 15000,
    "expiresAt": "2026-12-16T10:35:00.000Z"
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
  "date": "2026-12-15T10:24:18.412Z",
  "data": {
    "exportId": "exp_5f2c9a7be1d04386a2c7f0b9",
    "error": "Connection reset by peer",
    "errorCode": "ECONNRESET",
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
| `data.text.plain`, `data.text.html`, `data.text.hasMore` | `notifyText` is on (it is by default). Each body is cut at `notifyTextSize`, and `hasMore` says whether one was |
| `data.text.webSafe` | `notifyWebSafeHtml` is on; `html` is then the [web-safe](/docs/receiving/web-safe-html) rendering |
| `data.text.markdown` | `notifyMarkdown` is on (since v2.97.0) |
| `data.text.removed` | `notifyNewContentOnly` is on together with `notifyWebSafeHtml` or `notifyMarkdown` (since v2.97.0) |
| `data.attachments[].content` | `notifyAttachments` is on and the attachment fits `notifyAttachmentSize`. The attachments themselves are always listed |
| `data.headers` | The header is named, in lower case, in `notifyHeaders`, or the list has `*` |
| `data.otp` | The message has an `OTP-Token` header and `notifyHeaders` names it |
| `data.calendarEvents` | `notifyCalendarEvents` is on and the message has a calendar file |
| `data.summary` | `generateEmailSummary` is on and the message is in the Inbox |
| `data.labels` | Gmail accounts (IMAP and API), and MS Graph accounts, where the array carries Outlook categories |
| `data.category` | Gmail API accounts, and Gmail accounts over IMAP with `resolveGmailCategories` on |
| `data.uid`, `data.path`, `data.specialUse` | IMAP accounts |
| `data.emailId`, `data.threadId` | The server provides them: Gmail, MS Graph and IMAP servers with OBJECTID support |
| `data.preview` | Gmail API and MS Graph accounts |
| `data.isAutoReply`, `data.isBounce`, `data.isComplaint` | Detected on the message. Bounces are checked in the Inbox and Junk folders, complaints in the Inbox |
| `data.relatedMessageId` | With `isBounce` or `isComplaint`, when the report names the original message |
| `data.deliveryReport` | The message is a delivery status notification reporting a delivery or a delay, in the Inbox |

All of them are fields of `messageNew`.

## Delivery and Retries

A delivery counts as successful on any `2xx` response. Any other outcome is retried with exponential backoff, by default up to 10 attempts in total starting 5 seconds apart, both of which are settings. A delivery that is given up on can be listed and retried, in the admin interface under **System > Queues** or with `GET /v1/webhooks/failed`. The exact rules, the failures that are not retried, and how a receiver can ask for a pause are under [Delivery and retries](/docs/webhooks/overview#delivery-and-retries).

## See Also

- [Webhooks overview](/docs/webhooks/overview) - Setup, headers, signatures, retries and debugging
- [Webhook routing](/docs/webhooks/webhook-routing) - Different events to different endpoints, with their own filters
- [Low-code integrations](/docs/integrations/low-code) - Posting events to chat and automation services without code
- [Webhooks API](/docs/api-reference/webhooks-api) - The endpoints for targets, routes, tests and failed deliveries
- [Quick reference](/docs/reference/quick-reference) - The same events in one table with the API and settings summaries
