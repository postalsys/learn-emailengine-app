---
title: Google's AI Rules and API Quotas in 2027
sidebar_label: AI Rules and Quotas
sidebar_position: 8
description: What Google's Workspace AI Tools Addendum and the 2027 Gmail API quota changes mean for Gmail API accounts in EmailEngine, and what to check before February 1 and April 1
keywords:
  - Workspace AI Tools Addendum
  - Google Workspace MCP requirement
  - Gmail API quota
  - Gmail API Scaled Tier
  - AI agents Gmail API
---

# Google's AI Rules and API Quotas in 2027

Two Google changes affect applications that use the Gmail API, and so the [Gmail API accounts](./gmail-api) of EmailEngine:

| Date | Change |
| --- | --- |
| 1 February 2027 | The [Workspace AI Tools Addendum](https://workspace.google.com/terms/ai-tools) takes effect. Tools driven by AI must reach Google Workspace data through Google's own MCP servers |
| 1 April 2027 | Google [enforces its standard usage limits](https://developers.google.com/workspace/guides/quota-usage-tiers) on every Cloud project, and starts to bill projects of the paid tier for REST API usage above a daily allowance |

Both apply to your Google Cloud project, not to EmailEngine as a product. You register the OAuth2 application or service account in your own project, so what counts is what your whole product does with the mail, and how much your project uses the API.

:::info[About the Google rules on this page]
Every statement about Google describes its public documentation as read on 29 December 2026, linked where it is used. Google changes these rules, and decides each case itself. This page is not legal advice.
:::

## The AI Rule

The addendum says that a tool must use a Google MCP server when it:

- is, or is driven by, "an AI Agent, an AI Harness or an AI model", or
- "systematically retrieves user data for indexing, embedding, or querying by an AI model".

The second part does not depend on who sends the requests. Ordinary code that fetches mail so that a model can read it matches the wording too.

There is one exception, for [internal use](#internal-use).

### Which Uses Are Affected

Google publishes no list of examples. This table is our reading of the text:

| What happens with the mail of a Gmail API account | Does the rule apply? |
| --- | --- |
| No AI is involved | No |
| AI writes a text without reading the mailbox, and your code decides what to send and when | Unclear. Google does not describe this case |
| Your application passes synced messages to an AI model | Probably |
| EmailEngine's [AI processing](/docs/receiving/ai-processing) summarizes new messages | Probably |
| An AI agent works with the mailbox through EmailEngine's [MCP endpoint](/docs/mcp) or REST API | Probably |

EmailEngine's MCP endpoint is not a Google MCP server. It reads and sends mail with Gmail API requests, so an agent connected to it does not meet the requirement.

If your case is unclear, ask Google. The addendum also forbids hiding what a tool is to avoid the requirement.

### What Happens After 1 February

- Google's [quota documentation](https://developers.google.com/workspace/guides/quota-usage-tiers) says that external AI agents and similar tools that keep calling the REST APIs are limited to the Standard Tier quotas, whichever tier the project is in. It does not say that their requests are refused.
- Google's [announcement](https://workspace.google.com/blog/product-announcements/built-for-trust-and-control-new-ai-agent-protections-and-developer-tools-in-google-workspace) says that "technical enforcement" begins on that date, without describing it.
- The addendum still requires the MCP server, whatever the technical limits are.

EmailEngine keeps using the Gmail API. The [tools of Google's Gmail MCP server](https://developers.google.com/workspace/gmail/api/reference/mcp) have no equivalent of the `watch` and `history.list` methods, which EmailEngine needs to follow the changes of a mailbox.

### Internal Use {#internal-use}

A Google Workspace organization that runs EmailEngine for its own mailboxes can be exempt. According to Google's [description of the internal-use exception](https://developers.google.com/workspace/guides/quota-dashboard#turn-on-internal):

- The project is used only by the organization's own users, and is not used by a third party to access Workspace data.
- It has an Internal OAuth audience, service accounts, or both, and no external OAuth clients.
- A super administrator of the organization turns the exception on in the Google Cloud console.

A product that connects its customers' mailboxes through its own project does not fit this description.

### Keep AI Away From Gmail API Accounts

Both AI features of EmailEngine are off by default. When you use them and do not want them to touch Gmail API accounts:

- **AI processing:** under **Configuration** > **AI processing**, list the accounts that may be processed in the **Which emails to send** card. The filter names the accounts to include, so add new accounts to it as you connect them. See [Choosing Which Emails Are Processed](/docs/receiving/ai-processing#choosing-which-emails-are-processed).
- **MCP endpoint:** give each agent a token [bound to one account](/docs/mcp/access-control#account-binding), and create none for Gmail API accounts.

EmailEngine does not know what your own application does with the messages it receives over webhooks and the REST API.

### Accounts Over IMAP and SMTP

The addendum supplements the terms of the Google Workspace APIs and does not mention IMAP or SMTP. It does define the ways to reach user data broadly, connectors and third-party services included. Do not move accounts to [IMAP and SMTP](./gmail-imap) only to avoid the rule without asking Google first. The quotas below are those of the Gmail API and do not apply to IMAP and SMTP connections.

## The Quotas

Every Cloud project is in the free Standard Tier unless you change it. Its [Gmail API limits](https://developers.google.com/workspace/gmail/api/reference/quota) are counted in quota units:

| Limit | Quota units per minute |
| --- | --- |
| Per project, all accounts together | 1,200,000 |
| Per user, which is one mailbox | 6,000 |

Usage in the Standard Tier is never billed. Requests above a limit are refused until the minute has passed.

### What EmailEngine Uses

The cost of each method is Google's. The number of requests is what EmailEngine makes for the operation:

| Operation | Gmail API requests | Quota units |
| --- | --- | --- |
| Check for changes | `history.list` | 2 |
| Process a new message | `messages.get` in full | 60 |
| Read a message | `messages.get` in full | 60 |
| Download an attachment | `messages.attachments.get` | 20 |
| List messages | `messages.list`, then `messages.get` in full for each message | 5, and 60 for each message |
| List messages with [`compact=true`](/docs/api-reference/messages-api#compact-entries), since v2.100.0 | `messages.list` twice, then `messages.get` without the body for each message | 10, and 20 for each message |
| Read a [conversation](/docs/sending/threading/searching-threads#get-a-whole-conversation) | `threads.get` in full | 120, however long it is |
| Send a message | `messages.send`, then `messages.get` for the final Message-ID | 120 |
| Change the flags or labels of a message | `messages.modify` | 5 |
| Move a message to trash | `messages.trash` | 20 |
| Renew the Gmail watch | `watch` | 100 |

These are the usual minimums. Attachments added to webhooks, for example, cost an extra request each. A [send-only account](./gmail-api-scopes#send-only-accounts) cannot read the sent message back, so sending costs it 100 units.

Listing is what reaches the limit of a mailbox first. A page of 20 messages costs 1,205 units in full and 410 with `compact=true`, so a mailbox can list 4 full or 14 compact pages of that size in a minute. To use less:

- List with `compact=true`. Such an entry says whether a message has attachments, but does not list them.
- React to [webhooks](/docs/webhooks/overview) instead of listing folders on a schedule.
- Keep `pageSize` small, and store what you have already read.
- Spread out jobs that go through a whole mailbox.

Since v2.100.0 a page of a Gmail API account holds at most 50 messages, or 200 with `compact=true`, whatever `pageSize` asks for, so one page cannot use up the minute. Continue with `nextPageCursor`. The [MCP listing tools](/docs/mcp/tools#short-message-entries) and the message browser of the admin interface use compact listings.

### When a Limit Is Reached

EmailEngine waits and retries a refused request up to 3 times, for no more than 8 seconds in total. After that the operation fails with Google's error. Sending is different: the message goes back to the queue and is tried again later, up to its number of [delivery attempts](/docs/sending/basic-sending#custom-retry-attempts).

The [`oauth2_api_request` metric](/docs/advanced/monitoring) counts the retried requests with the labels `provider="gmail"` and `status="rate_limited"`.

### Projects With Higher Limits

A project that has been granted higher limits goes back to the Standard Tier limits on 1 April 2027, unless you do one of these before that date:

- **Turn on the Scaled Tier.** It needs a billing account. Gmail API requests are [billed](https://developers.google.com/workspace/guides/quota-pricing) only above a daily allowance, which is 70 million requests for the methods Google calls Light, 10 million for Medium and 1 million for Premium.
- **Turn on the [internal-use exception](#internal-use)**, when the project qualifies.

The Scaled Tier does not raise the REST API limits of an application that falls under the AI rule.

## What to Check

**Before 1 February 2027**

1. Find out whether AI reads the mail of your Gmail API accounts: in your own application, in EmailEngine's AI processing, or through an agent on the MCP endpoint.
2. If it does, or if you are not sure, ask Google how the addendum applies to you, or [keep AI away from these accounts](#keep-ai-away-from-gmail-api-accounts).
3. If you use EmailEngine only inside your own organization, ask your Workspace administrator about the internal-use exception.

**Before 1 April 2027**

1. Open the [quota dashboard](https://developers.google.com/workspace/guides/quota-dashboard) of your project in the Google Cloud console, and compare your usage with the Standard Tier limits.
2. If the project has higher limits that you need, turn on the Scaled Tier or the internal-use exception.

## See Also

- [Setting Up Gmail API](./gmail-api) - The connection these rules apply to
- [Google Verification and Security Assessment](./google-verification) - Google's review of applications that read mail
- [AI Processing](/docs/receiving/ai-processing) - What EmailEngine sends to an AI provider, and when
- [MCP Access Control](/docs/mcp/access-control) - What an AI agent can reach through EmailEngine
