---
title: CRM Integration
sidebar_position: 9
description: "Connecting EmailEngine to a CRM: account onboarding, syncing mail into contact records from webhooks, and sending from the user's own mailbox"
---

# CRM Integration Guide

A CRM email integration connects the CRM users' own mailboxes to the platform, for two purposes:

- **Tracking**: email a user exchanges with a contact appears on that contact's timeline, whichever mail client the user wrote it in
- **Sending**: a user writes to a contact from the CRM, and the message leaves from the user's own mailbox

This guide builds both with EmailEngine. It has four parts, in the order to build them:

| Part | What it does | Section |
|------|--------------|---------|
| Account onboarding | Sends the user to a hosted form that connects their mailbox | [Connecting Email Accounts](#connecting-email-accounts) |
| Webhook receiver | Verifies and queues the events of new mail | [Listening for New Mail](#listening-for-new-mail) |
| Message processing | Skips duplicates, tells incoming from sent, and links the message to contacts | [Processing Messages](#processing-messages) |
| Sending | Submits a message through the user's mailbox | [Sending Emails from the CRM](#sending-emails-from-the-crm) |

```mermaid
graph LR
    Email[Mail servers<br/>Gmail, Microsoft 365, IMAP]
    EmailEngine[EmailEngine]
    subgraph CRM
        Receiver[Webhook receiver]
        Registry[Message registry]
        Timeline[Contact timeline]
    end

    Email <--> EmailEngine
    EmailEngine -->|messageNew webhook| Receiver
    Receiver --> Registry
    Registry -->|not seen before| Timeline
    CRM -->|submit API| EmailEngine
```

The code examples are in PHP and call EmailEngine with the [PHP SDK](/docs/integrations/php). The requests are the same from any language.

## Connecting Email Accounts

### The Hosted Authentication Form

Rather than asking for mailbox passwords in your own interface, create a link to EmailEngine's [hosted authentication form](/docs/accounts/hosted-authentication) and redirect the user to it. The form handles both password logins and OAuth2 sign-in with Gmail or Microsoft 365, and your application never sees the credentials.

```bash
curl -X POST "https://emailengine.example.com/v1/authentication/form" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "account": "user-1042",
    "name": "Jane Doe",
    "email": "jane.doe@example.com",
    "subconnections": ["\\Sent"],
    "redirectUrl": "https://crm.example.com/settings/email"
  }'
```

| Field | Description |
|-----------|-------------|
| `account` | The ID the account gets in EmailEngine. Use the CRM's own user ID, so that a webhook names the user directly |
| `name` | The user's display name |
| `email` | The user's email address, filled in on the form |
| `subconnections` | Folders to watch as closely as the Inbox, see [Noticing Sent Mail Promptly](#noticing-sent-mail-promptly) |
| `redirectUrl` | Where the user returns after connecting the account |

The response holds the URL of the form. Redirect the user's browser to it:

```json
{
  "url": "https://emailengine.example.com/accounts/new?data=eyJhY2NvdW50IjoidXNlci0xMDQyIn0&sig=2VnZ6l0c"
}
```

The user picks how to connect, signs in, and returns to `redirectUrl`. EmailEngine then indexes the mailbox. Messages that were in the mailbox before are not reported as new; to load the history of an account, [list its messages](/docs/receiving/message-operations) or see [`notifyFrom`](/docs/webhooks/messagenew#when-this-event-is-triggered).

Store the account ID with the CRM user before you redirect. Events can arrive before the user is back in the CRM.

### Noticing Sent Mail Promptly

An IMAP server notifies EmailEngine about changes in one folder per connection, which is the Inbox. (On Gmail it is All Mail, which holds sent messages too, so Gmail needs none of the below.) Other folders are checked periodically, every 15 minutes by default. A reply from a contact can then reach the timeline before the message it answers, because the Sent folder has not been checked yet.

A [sub-connection](/docs/accounts/managing-accounts#enable-sub-connections) watches one more folder at once. `"subconnections": ["\\Sent"]` in the request above names the Sent folder by its special-use flag, so it works whatever the provider calls the folder.

Each sub-connection is one more IMAP session on the account, and providers limit how many an account may have, so list only the folders that need it. Accounts on Gmail, the Gmail API and Microsoft Graph included, are notified about sent mail as well and ignore the entry.

### Correcting the Sent Folder

EmailEngine detects the Sent folder from what the server reports. Some mailboxes have several, such as `Sent` and `Sent Messages`, and the wrong one may be chosen. Let the user pick the folder and store it with the account. `sentMailPath` belongs to the IMAP configuration, so this applies to IMAP accounts:

```php
<?php

$ee->accounts->update('user-1042', [
    'imap' => [
        'partial' => true, // change only the listed fields
        'sentMailPath' => 'Sent Messages',
    ],
]);
```

## Listening for New Mail

### Choosing the Events

One event carries most of a CRM sync: `messageNew`, sent for every message that appears in a folder, incoming and sent alike. A [webhook route](/docs/webhooks/webhook-routing) can limit it to the two folders that matter and to the fields the CRM uses, so the CRM receives no message text it does not need:

```json
{
  "name": "New mail to the CRM",
  "targetUrl": "https://crm.example.com/webhooks/emailengine",
  "filter": {
    "events": ["messageNew"],
    "paths": ["\\Inbox", "\\Sent"],
    "fields": [
      "eventId", "account", "date",
      "data.id", "data.messageId", "data.emailId", "data.threadId",
      "data.messageSpecialUse", "data.subject",
      "data.from", "data.to", "data.cc"
    ]
  }
}
```

Create it with [`POST /v1/webhookRoutes`](/docs/api/post-v-1-webhookroutes) or with the same values in the admin interface. If users have mail filters that move incoming mail to folders of their own, leave out `paths` and decide by folder in the receiver, as the code below does.

If the CRM is the only receiver of events, the [default webhook](/docs/webhooks/overview#1-configure-the-webhook-url) works as well: enter the URL on **Configuration > Webhooks** and tick **New email**.

Other events a CRM may want are [`messageBounce`](/docs/webhooks/messagebounce), to mark an address as undeliverable, and [`authenticationError`](/docs/webhooks/authenticationerror), to ask the user to reconnect the mailbox.

### Receiving a Webhook

Verify the signature, put the event on a queue, and answer with a `2xx` status. Do the work afterwards, since a delivery that is not answered in time is sent again:

```php
<?php

$rawBody = file_get_contents('php://input');
$signature = $_SERVER['HTTP_X_EE_WH_SIGNATURE'] ?? '';

// $ee is an SDK client created with the serviceSecret option
if (!$ee->verifyWebhookSignature($rawBody, $signature)) {
    http_response_code(401);
    exit;
}

$queue->push(json_decode($rawBody, true)); // your job queue
http_response_code(200);
```

See [Create a Webhook Handler](/docs/webhooks/overview#create-a-webhook-handler) for the same in other languages. To see the handler work before a mailbox is connected, [send it a sample `messageNew` event](/docs/webhooks/overview#send-a-test-webhook).

The body that arrives through the route above:

```json
{
  "event": "messageNew",
  "account": "user-1042",
  "date": "2026-12-15T10:24:18.412Z",
  "data": {
    "id": "AAAADAAABy4",
    "messageId": "<d1f7c3a2-6b0e-4c55@example.net>",
    "messageSpecialUse": "\\Inbox",
    "subject": "Delivery date for order #10482",
    "from": { "name": "John Smith", "address": "john.smith@example.net" },
    "to": [
      { "name": "Jane Doe", "address": "jane.doe@example.com" }
    ]
  }
}
```

## Processing Messages

### Telling Incoming from Sent

`data.messageSpecialUse` names the kind of folder the message is in:

| Value | Treat as |
| --- | --- |
| `\Inbox` | Incoming |
| `\Sent` | Sent |
| `\Drafts`, `\Junk`, `\Trash` | Ignore |
| Not set | A folder the user created. Usually incoming mail that a mail filter moved |

```php
<?php

function emailDirection(array $payload): ?string
{
    return match ($payload['data']['messageSpecialUse'] ?? null) {
        '\\Sent' => 'sent',
        '\\Drafts', '\\Junk', '\\Trash' => null,
        default => 'incoming',
    };
}
```

### Skipping Messages Seen Before

`messageNew` means that a message is new in a folder. Moving a message from the Inbox to another folder is a deletion followed by a new message, and the EmailEngine message ID (`data.id`) can change on the way. Two identifiers stay the same:

- **`data.messageId`**, the `Message-ID` header. Almost every message has one
- **`data.emailId`**, an identifier from the mail server. Accounts on the Gmail API and Microsoft Graph have it, and so do IMAP accounts on Gmail and on servers with the `OBJECTID` extension

Keep a registry of the messages already logged, with a unique key over the user and the message:

```sql
CREATE TABLE message_registry (
  user_id VARCHAR(255) NOT NULL,
  message_id VARCHAR(255) NOT NULL,
  processed_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, message_id)
);
```

Inserting into it tells whether the message is new. Check the direction first: a draft usually keeps its `Message-ID` when it is sent, so a registered draft would hide the sent message.

```php
<?php

function processNewMessage(PDO $db, array $payload): void
{
    $direction = emailDirection($payload);
    $messageId = $payload['data']['messageId'] ?? $payload['data']['emailId'] ?? null;

    if ($direction === null || $messageId === null) {
        return;
    }

    $insert = $db->prepare('INSERT IGNORE INTO message_registry (user_id, message_id) VALUES (?, ?)');
    $insert->execute([$payload['account'], $messageId]);

    if ($insert->rowCount() === 0) {
        return; // logged before
    }

    foreach (contactAddresses($payload, $direction) as $address) {
        $contact = findContactByEmail($address); // your contact lookup
        if ($contact) {
            logEmailActivity($contact, $payload, $direction); // your timeline
        }
    }
}
```

The registry is kept per user on purpose: a message from one CRM user to another is sent mail for the first and incoming mail for the second.

### Finding the Contact

For an incoming message the contact is the sender. For a sent one it is any of the recipients:

```php
<?php

function contactAddresses(array $payload, string $direction): array
{
    $data = $payload['data'];

    $entries = $direction === 'incoming'
        ? [$data['from'] ?? []]
        : array_merge($data['to'] ?? [], $data['cc'] ?? []);

    $addresses = array_map(
        fn (array $entry): string => strtolower($entry['address'] ?? ''),
        $entries
    );

    return array_unique(array_filter($addresses));
}
```

`from` is a single object, not a list, and is absent on a message without a sender. A sent message to several contacts becomes one activity per contact, or one activity linked to all of them, as the CRM's data model allows.

To group a conversation, use `data.threadId` where the server provides it; see [Threading](/docs/sending/threading). To show the text of a message, read it on demand with [`GET /v1/account/{account}/message/{message}`](/docs/api/get-v-1-account-account-message-message) rather than storing it.

## Sending Emails from the CRM

[`POST /v1/account/{account}/submit`](/docs/api/post-v-1-account-account-submit) sends through the user's own mailbox:

```php
<?php

use Postalsys\EmailEnginePhp\EmailEngine;

$ee = new EmailEngine(
    accessToken: getenv('EMAILENGINE_TOKEN'),
    baseUrl: getenv('EMAILENGINE_URL'),
);

$result = $ee->messages->submit('user-1042', [
    'to' => [['name' => 'John Smith', 'address' => 'john.smith@example.net']],
    'subject' => 'Your delivery date',
    'html' => '<p>Your order ships on Monday.</p>',
]);

// Keep both with the CRM activity
$messageId = $result['messageId'];
$queueId = $result['queueId'];
```

Without a `from` address EmailEngine uses the one stored with the account. To answer a message, send `reference` with the `data.id` of the original instead of `to` and `subject`; see [Replies and Forwards](/docs/sending/replies-forwards).

The message is queued, not sent within the request. The outcome arrives as a `messageSent`, `messageDeliveryError` or `messageFailed` webhook with the same `queueId`; see [Sending Emails](/docs/sending).

A copy of the message appears in the Sent folder and is reported with `messageNew`, like mail the user sent from another client. If the CRM logs the activity when it submits the message, add the returned `messageId` to the registry as well, so that the webhook does not log it a second time. Some servers replace the `Message-ID` when they accept a message; the [`messageSent`](/docs/webhooks/messagesent) webhook then carries the final one in `messageId` and the submitted one in `originalMessageId`.

## Going to Production

- **Capacity**: worker threads, webhook concurrency and Redis sizing are covered in [Performance Tuning](/docs/advanced/performance-tuning)
- **Stored data**: mailbox credentials are encrypted at rest only when the instance runs with a secret, see [Encryption](/docs/deployment/encryption). Message content is read from the mailbox on demand; pending webhooks and outgoing messages pass through Redis. See [Data and Security Compliance](/docs/deployment/compliance)
- **Access**: give the CRM an [access token](/docs/api-reference/access-tokens) limited to what it does
- **Leaving users**: delete the account with [`DELETE /v1/account/{account}`](/docs/api/delete-v-1-account-account) when a user disconnects the mailbox or leaves, and remove the registry entries

## See Also

- [PHP Integration](/docs/integrations/php) - The SDK used in the examples, its options and error handling
- [Hosted Authentication](/docs/accounts/hosted-authentication) - Every option of the onboarding form
- [Webhooks Overview](/docs/webhooks/overview) - Delivery, retries, signatures and debugging
- [Tracking Replies](/docs/receiving/tracking-replies) - Matching an incoming message to an outgoing one
- [Webhook Routes](/docs/webhooks/webhook-routing) - Selecting events and fields for each receiver
- [Google Verification](/docs/accounts/gmail/google-verification) - What Google asks for before your customers can connect Gmail
- [CRM email integration](https://emailengine.app/crm-email-integration) - The same integration as a product overview, with pricing
