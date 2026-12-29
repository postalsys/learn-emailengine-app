---
title: IMAP Indexers
sidebar_position: 11
description: Choose between the full indexer, which detects every change in an IMAP mailbox, and the fast indexer, which detects only new messages
---

# IMAP Indexers

EmailEngine keeps an index of every IMAP mailbox in Redis and finds changes by comparing the index with the server. The `imapIndexer` setting of an account decides how much is indexed: `full` detects every change, `fast` detects only new messages and stores almost nothing.

| | `full` (default) | `fast` |
|---|---|---|
| New messages ([`messageNew`](/docs/webhooks/messagenew)) | Detected | Detected |
| Deleted messages ([`messageDeleted`](/docs/webhooks/messagedeleted)) | Detected | Not detected |
| Flag changes, such as read or starred ([`messageUpdated`](/docs/webhooks/messageupdated)) | Detected | Not detected |
| Message moved to another folder | Reported as deleted in one folder and new in the other | Reported only as new in the target folder |
| Stored in Redis | One entry for every message | The next expected UID of every folder |
| First sync | Reads the flags of every message | Reads the status of every folder |

Choose `full` when your application mirrors a mailbox, such as a CRM or a mail client. Choose `fast` when it only processes incoming mail, or when large mailboxes take too much Redis memory.

:::note[IMAP only]
Indexers apply to accounts that sync over IMAP: accounts with a password, and OAuth2 accounts whose application uses the **IMAP and SMTP** connection. Gmail API and Microsoft Graph accounts find changes through those APIs and have no indexer.
:::

## How They Work

The **full** indexer stores the UID, flags, modification sequence and date of every message, and for Gmail the message ID and labels as well. It handles the notifications a server sends about deleted and changed messages as they arrive, and compares the stored entries with the mailbox on every sync.

The **fast** indexer stores only the UID that the next new message in a folder will get. Every message with that UID or a higher one is new. Notifications about deleted and changed messages are ignored, because there is nothing stored to compare them with.

From v2.67.1 to v2.99.1 the fast indexer sent `messageNew` twice for a message that arrived while EmailEngine was connected: on arrival, and again with the next message in the folder or after a reconnect. The second event has the same `id`, and `seemsLikeNew` is `false`. This is fixed in v2.100.0.

## Setting the Indexer

### Global Default

Set the indexer that new accounts get with the [settings API](/docs/api/post-v-1-settings):

```bash
curl -X POST https://emailengine.example.com/v1/settings \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "imapIndexer": "full"
  }'
```

In the admin interface it is **Indexing method** in the **IMAP accounts** card, under **Configuration** > **Email processing**.

The value is copied to an account when the account is registered. Changing the default later affects only accounts registered after that.

### New Account

Send `imapIndexer` when you register the account. `notifyFrom` with a date in the past also reports the messages received since then as new:

```bash
curl -X POST https://emailengine.example.com/v1/account \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "account": "user123",
    "name": "John Doe",
    "email": "user@example.com",
    "imapIndexer": "fast",
    "notifyFrom": "2026-01-01T00:00:00.000Z",
    "imap": {
      "host": "imap.example.com",
      "port": 993,
      "secure": true,
      "auth": {
        "user": "user@example.com",
        "pass": "password123"
      }
    }
  }'
```

### Existing Account {#changing-indexer-for-existing-account}

An existing account changes its indexer through a [flush](/docs/accounts/managing-accounts#flushing-accounts), because the stored index has to be built again:

```bash
curl -X PUT https://emailengine.example.com/v1/account/user123/flush \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "flush": true,
    "imapIndexer": "full"
  }'
```

The response is `{"flush": true}`. The account is paused for a few seconds while its index is deleted, then it reconnects, builds the new index, and sends [`accountInitialized`](/docs/webhooks/accountinitialized) again. Messages that are already in the mailbox are not reported as new, unless the request carries a `notifyFrom` date in the past.

## Checking the Indexer of an Account

[`GET /v1/account/{account}`](/docs/api/get-v-1-account-account) returns the indexer of an IMAP account as `imapIndexer`.

## See Also

- [Managing accounts](/docs/accounts/managing-accounts) - Registering, flushing and updating accounts
- [Continuous email processing](/docs/receiving/continuous-processing) - Building a pipeline on `messageNew` webhooks
- [Performance tuning](/docs/advanced/performance-tuning) - Other ways to lower the load of large mailboxes
- [Webhooks overview](/docs/webhooks/overview) - The events an account sends
