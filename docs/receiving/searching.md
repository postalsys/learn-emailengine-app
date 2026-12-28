---
title: Searching Messages
sidebar_position: 6
description: "Search the messages of an account on the mail server: every search criterion, what each backend supports, paging, and common searches"
keywords:
  - email search
  - search queries
  - IMAP search
  - message filtering
  - search operators
---

# Searching Messages

The [search endpoint](/docs/api/post-v-1-account-account-search) finds messages in a connected account. The search runs on the mail server, so only matching messages are transferred: for IMAP accounts the criteria are translated into an IMAP SEARCH command, for Gmail API accounts into a Gmail query string, and for Microsoft Graph accounts into an OData `$filter` (or `$search`, see below).

The request is a `POST` with the folder in the `path` query parameter and the criteria in a `search` object in the body. Both are required; an empty `search` object matches every message in the folder. The response has the same shape as the [message listing](/docs/receiving/message-operations#listing-messages), newest first, with the same `cursor` paging. Add `compact=true` to the query string (since v2.92.0) to receive each match in a [short form](/docs/api-reference/messages-api#compact-entries) with only the fields needed to pick a message.

A search covers the folder named in `path`. The special path `\All` searches the whole account on Gmail API and Microsoft Graph accounts and on IMAP accounts whose server has an All Mail folder (Gmail and some others); on other IMAP accounts it answers 404 with the code `AllMailNotAvailable` (since v2.92.0), and each folder has to be searched separately.

## Making a Search

Find messages in the Inbox whose subject contains "meeting":

```bash
curl -X POST "https://emailengine.example.com/v1/account/example/search?path=INBOX" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "search": {
      "subject": "meeting"
    }
  }'
```

**JavaScript:**

```javascript
async function search(accountId, folderPath, searchCriteria, extraParams = {}) {
  const params = new URLSearchParams({ path: folderPath, ...extraParams });

  const response = await fetch(
    `https://emailengine.example.com/v1/account/${accountId}/search?${params}`,
    {
      method: 'POST',
      headers: {
        'Authorization': 'Bearer YOUR_ACCESS_TOKEN',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ search: searchCriteria })
    }
  );

  if (!response.ok) {
    throw new Error(`Search failed: ${response.status}`);
  }

  return await response.json();
}

const results = await search('example', 'INBOX', { subject: 'meeting' });
console.log(`Found ${results.messages.length} messages on this page`);
```

The later examples on this page go through this `search` helper.

### Combining Criteria

All criteria in one `search` object must match. This finds the large unread invoices of the last seven days:

```javascript
const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 3600 * 1000);

const invoices = await search('example', 'INBOX', {
  subject: 'invoice',
  unseen: true,
  larger: 500000,
  since: sevenDaysAgo.toISOString().split('T')[0]
});
```

There is no OR operator. Search once per alternative and merge the results on the message `id`:

```javascript
async function searchAny(accountId, folderPath, alternatives) {
  const found = new Map();

  for (const criteria of alternatives) {
    const { messages } = await search(accountId, folderPath, criteria);
    messages.forEach(message => found.set(message.id, message));
  }

  return [...found.values()];
}

const matches = await searchAny('example', 'INBOX', [{ subject: 'invoice' }, { subject: 'payment' }]);
```

### Paging Through the Results

Search results page the same way as listings: set `pageSize` (default 20, maximum 1000) and follow `nextPageCursor` until it is `null`:

```javascript
async function searchAll(accountId, folderPath, searchCriteria) {
  const allResults = [];
  let cursor = null;

  do {
    const params = cursor ? { pageSize: 100, cursor } : { pageSize: 100 };
    const page = await search(accountId, folderPath, searchCriteria, params);

    allResults.push(...page.messages);
    cursor = page.nextPageCursor;
  } while (cursor);

  return allResults;
}

const allUnread = await searchAll('example', 'INBOX', { unseen: true });
```

`total` and `pages` are exact for IMAP accounts, approximate for Gmail API accounts, and can be missing for Microsoft Graph accounts, so do not drive the loop from them.

## Search Criteria

What a backend does with a criterion it does not support is in [Per-Backend Limits](#per-backend-limits).

### Text

| Criterion | Example | Matches messages whose |
| --- | --- | --- |
| `subject` | `"invoice"` | Subject contains the text |
| `body` | `"payment"` | Body contains the text |
| `from` | `"john@example.com"` | Sender address or name contains the text |
| `to`, `cc`, `bcc` | `"jane@company.com"` | Recipients of that kind contain the text |
| `header` | `{ "List-ID": "news.example.com" }` | Header contains the value. IMAP accounts accept any header name; Gmail API and Microsoft Graph accounts accept only `Message-ID` |

On IMAP accounts the server does the matching. [RFC 3501](https://www.rfc-editor.org/rfc/rfc3501#section-6.4.4) specifies a case-insensitive substring match, but how a server handles encodings and word boundaries in body text is its own. A `body` search can be slow on a large folder, because most servers read every message to answer it. Prefer the subject or the sender, and add a date range whenever the application knows one.

### Dates

| Criterion | Matches messages |
| --- | --- |
| `since` | Received on or after the date |
| `before` | Received before the date |
| `sentSince` | Sent on or after the date |
| `sentBefore` | Sent before the date |

Dates are given as `YYYY-MM-DD` or as a full ISO 8601 timestamp.

IMAP accounts compare `sentSince` and `sentBefore` against the Date header, and Microsoft Graph accounts against the message's `sentDateTime`. Gmail has no separate sent date, so Gmail API accounts treat `sentSince` like `since` and `sentBefore` like `before`.

IMAP servers compare whole days unless they support the WITHIN extension, Gmail API accounts reduce the date to its day, and Microsoft Graph's default mode compares the full timestamp. Allow a day of slack when an exact boundary matters, and filter the results on their `date`.

### Flags and Size

| Criterion | Value | Matches messages |
| --- | --- | --- |
| `seen`, `unseen` | boolean | That are read, or unread |
| `flagged` | boolean | That are flagged or starred |
| `answered` | boolean | That have been replied to |
| `draft` | boolean | That are drafts |
| `deleted` | boolean | That carry the `\Deleted` flag but are not yet expunged |
| `larger`, `smaller` | bytes | Larger, or smaller, than the size |

### UID and ID Operators

| Criterion | Example | Matches |
| --- | --- | --- |
| `uid` | `"12345"`, `"12345:12400"`, `"12345:*"` | Messages by UID or UID range |
| `seq` | `"1:100"` | Messages by sequence number range |
| `modseq` | `12345` | Messages modified after a modification sequence. Needs the CONDSTORE extension |
| `emailId` | `"1743d29c-b67d-4747-9016-b8850a5a39bd"` | One message by its globally unique ID |
| `threadId` | `"1743d29c-b67d-4747-9016-b8850a5a39bd"` | The messages of a thread. The [conversation endpoint](/docs/sending/threading/searching-threads#get-a-whole-conversation) reads a whole conversation in one request instead (since v2.92.0) |
| `emailIds` | `["id1", "id2"]` | Several messages by their `emailId`. Only the [bulk endpoints](/docs/receiving/message-operations#bulk-actions) read it, and only on Gmail API and Microsoft Graph accounts, where it replaces every other criterion |

`emailId` and `threadId` take the values listed messages carry in the fields of the same name, see [Message IDs](/docs/receiving/ids-explained). They need a server that assigns such IDs: Gmail API, Microsoft Graph, Gmail over IMAP, and IMAP servers with the OBJECTID extension (RFC 8474). On Gmail API accounts the other criteria are not applied when one of the two is set.

### Labels and Categories

`labels` filters by Gmail labels or Outlook categories (since v2.69.0). `has` matches messages that carry all of the listed labels, and `not` excludes messages that carry any of them:

```javascript
const pending = await search('example', '\\All', {
  labels: { has: ['Work', 'Urgent'], not: ['Done'] }
});
```

### Gmail Search Syntax

`gmailRaw` takes [Gmail search operators](https://support.google.com/mail/answer/7190), on Gmail API accounts and on Gmail accounts over IMAP. The string is added to the query EmailEngine builds from the other criteria and passed to Gmail untouched:

```javascript
const withFiles = await search('example', 'INBOX', {
  from: 'boss@company.com',
  gmailRaw: 'has:attachment category:primary'
});
```

## Per-Backend Limits

Not every criterion reaches every server. A criterion the backend cannot honor is rejected with a 400 and the code `UnsupportedSearchTerm`; one that needs an IMAP extension the server lacks is rejected with a 422 and the code `MissingServerExtension`. Exceptions are noted.

| Criterion                             | IMAP                     | Gmail API                             | Microsoft Graph (default `$filter`)               |
| ------------------------------------- | ------------------------ | ------------------------------------- | ------------------------------------------------- |
| `subject`, `from`, `body`             | Yes                      | Yes                                   | Yes                                               |
| `to`, `cc`, `bcc`                     | Yes                      | Yes                                   | Rejected; use `useOutlookSearch`                  |
| `since`, `before`                     | Yes                      | Yes                                   | Yes                                               |
| `sentSince`, `sentBefore`             | Yes                      | Treated as `since` / `before`         | Yes (`sentDateTime`)                              |
| `larger`, `smaller`                   | Yes                      | Yes                                   | Rejected; use `useOutlookSearch`                  |
| `seen`, `unseen`, `flagged`           | Yes                      | Yes                                   | Yes                                               |
| `draft`                               | Yes                      | Rejected                              | Yes                                               |
| `answered`, `deleted`                 | Yes                      | Rejected                              | Rejected                                          |
| `uid`, `seq`, `modseq`                | Yes                      | Rejected                              | Rejected                                          |
| `header`                              | Any header               | `Message-ID` only                     | `Message-ID` only                                 |
| `emailId`, `threadId`                 | With OBJECTID or Gmail (422 elsewhere) | Yes                     | Yes                                               |
| `emailIds`                            | Ignored                  | Bulk endpoints only                   | Bulk endpoints only                               |
| `gmailRaw`                            | Gmail IMAP only (422 elsewhere) | Yes                            | No effect                                         |
| `labels`                              | Gmail IMAP only (422 elsewhere) | Yes                            | Yes                                               |

### Microsoft Graph `$search` mode

Add `useOutlookSearch=true` to the query string (available since v2.48.3) to run the criteria through Graph's `$search` instead of `$filter`. This mode accepts only `from`, `to`, `cc`, `bcc`, `subject`, `body`, `larger`, `smaller`, `before`, `sentBefore`, `since` and `sentSince`. Any other field in the `search` object, the flag criteria, `header`, `emailId`, `threadId` and `labels` included, is rejected with a 400 and the code `UnsupportedSearchTerm`, so it is a different search rather than a wider one. The cost:

- At most 1,000 results, ordered by relevance rather than date
- No `total`, no `pages` and no `prevPageCursor` in the response; only `nextPageCursor` pages through the results
- Dates are matched by day
- A cursor that Graph no longer accepts fails with a 400 and the code `SearchCursorExpired`; run the search again

Leave it off unless you need one of the fields `$filter` cannot reach.

## Common Searches

### Find Messages with Attachments

There is no attachment criterion. List or search the folder and filter on the `attachments` array of each result. On a Gmail account, `gmailRaw: 'has:attachment'` does it on the server instead:

```javascript
async function searchWithAttachments(accountId, folderPath, searchCriteria = {}) {
  const data = await search(accountId, folderPath, searchCriteria, { pageSize: 100 });

  return data.messages.filter(msg => msg.attachments && msg.attachments.length > 0);
}
```

This looks at one page of results; use `searchAll` from above to look at all of them.

### Find a Message by Its Message-ID

A `header` search for `Message-ID` works on every backend:

```javascript
async function findByMessageId(accountId, messageId) {
  // INBOX and the sent folder cover most messages; \Sent resolves to the real folder
  const folders = ['INBOX', '\\Sent'];

  for (const folder of folders) {
    const data = await search(accountId, folder, {
      header: { 'Message-ID': messageId }
    });

    if (data.messages && data.messages.length > 0) {
      return {
        folder: folder,
        message: data.messages[0]
      };
    }
  }

  return null; // Not found
}

const result = await findByMessageId('example', '<abc123@example.com>');
if (result) {
  console.log(`Found in ${result.folder}: ${result.message.subject}`);
}
```

On Gmail API and Microsoft Graph accounts, and on IMAP accounts with an All Mail folder such as Gmail over IMAP, searching `path=\All` covers the whole account in one request. A Microsoft Graph result then has the `path` of its folder, and a Gmail result has `labels`.

### Act on Every Match

When the action is a flag change, a move or a delete, send the criteria to the [bulk endpoints](/docs/receiving/message-operations#bulk-actions) instead of looping over the results, and let the server apply it to every match in one request.

## See Also

- [Message operations](/docs/receiving/message-operations) - Acting on the messages a search returns, one at a time or in bulk
- [Searching threads](/docs/sending/threading/searching-threads) - Retrieving a whole conversation
- [Message IDs](/docs/receiving/ids-explained) - The identifiers a search result carries
- [Search API](/docs/api/post-v-1-account-account-search) - The endpoint reference
