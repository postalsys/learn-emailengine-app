---
title: AI Processing
sidebar_position: 12
description: How EmailEngine sends incoming mail to an OpenAI-compatible model for summaries, sentiment, events, actions and a risk score, and what the messageNew payload then carries
---

# AI Processing

EmailEngine can send each new Inbox message to an OpenAI-compatible model and attach what the model returns to the `messageNew` webhook. This page documents the feature, the settings behind it, and the checks that run before and after the model's turn.

## Overview

With AI processing on, every new Inbox message, or every one the [filter](#choosing-which-emails-are-processed) selects, is summarized by the configured model:

- **Email Summarization**: Generate concise summaries of incoming emails
- **Sentiment Analysis**: Detect positive, neutral, or negative sentiment
- **Event Extraction**: Identify events and dates mentioned in emails
- **Action Items**: Extract tasks and due dates
- **Fraud Detection**: Assess risk of scam or phishing emails
- **Reply Detection**: Identify if sender expects a response

:::tip[Looking for agent access instead?]
This page is about EmailEngine calling a model to process incoming mail. If you want the opposite - an AI assistant calling EmailEngine to search, read and send mail on demand - see [MCP for AI Agents](/docs/mcp).
:::

### Requirements

An OpenAI API key, or a key for an OpenAI-compatible endpoint. The **API Endpoint** field (`openAiAPIUrl`) points EmailEngine at Azure OpenAI or a compatible gateway instead of `https://api.openai.com`. Both the key and the endpoint are among the settings refused to a narrowed access token, so only a full `api` credential or the admin interface can change where the key is sent.

## Email Processing and Summarization

### Enable AI Processing

1. Open **Configuration** > **AI processing** in the admin interface (`/admin/config/ai`)
2. Turn on **Process new emails with AI**
3. In the **AI provider** card, enter the key in **API key**, and the base URL in **API endpoint** when the provider is not OpenAI
4. Pick a model in **Model**
5. Optionally narrow down the messages under **Which emails to send**, see [Choosing Which Emails Are Processed](#choosing-which-emails-are-processed)
6. Click **Save changes**

The summaries are generated from the message text, and EmailEngine only fetches text for a new message when **Include email text and HTML** (`notifyText`) is enabled under **Configuration** > **Webhooks**. Turning summaries on, from this page or by setting `generateEmailSummary` to `true` through the Settings API, turns `notifyText` on as well. Switching it off again afterwards leaves every message skipped for having no text.

![AI Processing configuration page](/img/screenshots/ai-config.png)
_The AI processing page with the switch, the AI provider card and the model picker_

### Model Selection

The **Model** field is a search box: type any part of a name or an id and pick from the list, which shows a one-line note on each model and lists the recommended ones, the models that suit reading mail at the price of running on every message, first. **Refresh models** calls the model listing endpoint of the configured API, keeps the chat models of what came back, and stores them, so the choices are whatever that key can use. Until the first refresh, the list is a small built-in one; in EmailEngine 2.95.0 that list is GPT-6 Luna (`gpt-6-luna`), GPT-6 Sol, GPT-6 Astra, GPT-5.6 Luna, GPT-5.6 Terra, GPT-5.4 Mini, GPT-5.4 Nano and GPT-5 Mini. The form starts on **Default**, which follows the built-in default model across upgrades (`gpt-6-luna` in 2.95.0); pick a named entry to pin one.

A configuration that leaves `openAiModel` unset, through the Settings API or by keeping the form on Default, gets `gpt-6-luna`. Email processing is short-context classification and summarization rather than deep reasoning, so the smallest model in the list is the reasonable starting point; move up only if the summaries or the extracted fields are visibly worse than you need, and compare on your own mail.

Reasoning models, GPT-5 and later, take a **Reasoning effort** (`openAiReasoningEffort`). Left at its default, EmailEngine sends `low` to such a model, which keeps the hidden reasoning that is billed as output short, and sends nothing to any other model. A model that does not support the chosen value, or the temperature and top-p set for it, gets the request again without that parameter, so one configuration works across OpenAI's model families and OpenAI-compatible servers.

Because the list comes from the API, a model named here can be retired and a new one can appear without this page changing. Check what the dropdown offers rather than planning around a specific name.

### How It Works

When AI processing is enabled, EmailEngine considers every new message whose folder is the account's Inbox (`messageSpecialUse` of `\Inbox`), that has a text or HTML body, and that is not older than the account's `notifyFrom` date. Nothing from other folders is processed:

1. Email arrives in monitored account
2. EmailEngine applies the [filter](#choosing-which-emails-are-processed), if one is configured
3. The decoded subject, sender and date, the headers that identify the message and carry the receiving server's authentication results, the attachment list, and the text are sent to the API for analysis, with a two-minute timeout per message
4. What the model returns is added to the `messageNew` webhook payload as `summary`

### Webhook Enhancement

With AI processing enabled, `messageNew` webhooks carry the model's answer as `summary`. With the built-in instructions it looks like this:

```json
{
  "account": "example",
  "event": "messageNew",
  "data": {
    "id": "AAAAGQAACeE",
    "from": {
      "name": "Jane Doe",
      "address": "jane@example.com"
    },
    "subject": "Project meeting tomorrow at 2pm",
    "summary": {
      "summary": "Jane asks to attend a project meeting tomorrow at 2pm in conference room A to discuss the Q4 roadmap.",
      "sentiment": "positive",
      "shouldReply": true,
      "riskAssessment": {
        "risk": 1
      },
      "events": [
        {
          "description": "Project meeting",
          "type": "meeting",
          "startTime": "2023-06-07T14:00:00",
          "location": "conference room A"
        }
      ],
      "actions": [
        {
          "description": "Attend the project meeting",
          "dueDate": "2023-06-07"
        }
      ]
    }
  }
}
```

The object is delivered as the model returned it: nothing is added to it and nothing is moved out of it. The properties the built-in instructions ask for are checked on the way (the sentiment is one of its three values, the risk is an integer from 1 to 5, the lists hold objects), and a value that does not fit is dropped rather than passed on. Properties that [custom instructions](#custom-instructions) add are passed on cut to size: text to 1000 characters, lists to 50 entries, nesting to four levels.

### Extracted Information

#### 1. Content Summary

One sentence of at most 150 characters saying what the sender wants or informs about:

```json
{
  "summary": "Request to contribute 2 to 5 euros for flower bouquets for choir teachers and concertmaster."
}
```

#### 2. Sentiment Assessment

One-word sentiment evaluation:

- **positive**: Friendly, enthusiastic, grateful
- **neutral**: Informational, factual
- **negative**: Complaint, frustration, anger

```json
{
  "sentiment": "positive"
}
```

#### 3. Reply Expectation

Boolean flag indicating if sender expects a response:

```json
{
  "shouldReply": true
}
```

#### 4. Events List

Meetings, appointments, deadlines and other events with a date or time, each with a `type` of `meeting`, `appointment`, `deadline` or `event`, a `startTime`, and `endTime` and `location` when the email states them. Times are ISO 8601 without a timezone, as local time at the sender:

```json
{
  "events": [
    {
      "description": "Flower bouquets for choir teachers",
      "type": "event",
      "startTime": "2023-05-22"
    },
    {
      "description": "End of year celebration",
      "type": "event",
      "startTime": "2023-06-15",
      "endTime": "2023-06-15T18:00:00"
    }
  ]
}
```

#### 5. Actions List

Tasks recipient is expected to perform:

```json
{
  "actions": [
    {
      "description": "Contribute 2 to 5 euros for flower bouquets",
      "dueDate": "2023-05-22"
    },
    {
      "description": "RSVP for end of year celebration",
      "dueDate": "2023-06-10"
    }
  ]
}
```

#### 6. Fraud Risk Assessment

Risk score from 1 to 5 (5 being highest risk), with the factors that raised it when it is above 1. It sits inside `summary`:

```json
{
  "summary": {
    "riskAssessment": {
      "risk": 4,
      "assessment": "Urgent request for a money transfer, and the sender address does not match the organisation the message claims to come from."
    }
  }
}
```

The score is not left to the model alone. See [What the model sees, and what is checked first](#what-the-model-sees-and-what-is-checked-first) below: the risk cannot go below the floor set by EmailEngine's own checks, and `riskAssessment.signals` lists what they found, for example:

```json
{
  "summary": {
    "riskAssessment": {
      "risk": 4,
      "assessment": "Checks run on the message found: executableAttachment: \"invoice.pdf.exe\".",
      "signals": ["executableAttachment", "replyToMismatch"]
    }
  }
}
```

**Note**: AI is good at detecting scams but less effective with spam.

### What the Model Sees, and What Is Checked First

Incoming mail is untrusted input, and a sender can write text meant for the model rather than for the reader. Three things happen before and after the model's turn:

- **Hidden text is kept out of the body.** Elements a mail client does not render (`display:none`, `visibility:hidden`, fonts below a pixel, near-zero opacity, the `hidden` attribute, scripts, styles, comments) are left out when the HTML is converted, and zero-width and bidirectional control characters are removed, so the `text` the model reads is what the recipient sees. Content clients do show, such as Outlook's conditional comments, stays. When the message has an HTML part, that part is what is read, however long the plain text part beside it is.
- **Signals are collected in code**, on the full message, and passed to the model as facts it must not argue with. They are also applied as a floor on the risk score after the answer, so a message that talks the model into "risk 1" still scores a 4 when it carries an executable:

| Signal | Floor | What it means |
|--------|-------|---------------|
| `executableAttachment` | 4 | An attachment that runs when opened, by extension (including double extensions such as `invoice.pdf.exe`) or by content type |
| `lookalikeDomain` | 4 | A link to a domain that mixes scripts to imitate another, such as a Cyrillic letter inside `paypal.com`, in unicode or punycode |
| `linkTargetMismatch` | 3 | Link text that names one host while the link goes to another, image alt text included |
| `scriptableAttachment` | 3 | An HTML or SVG attachment, which a browser runs code from |
| `displayNameAddressMismatch` | 3 | A display name that reads as an address on another domain than the sender's |
| `authenticationFailed` | 3 | A verified SPF, DKIM or DMARC failure |
| `replyToMismatch` | 2 | A Reply-To address on another domain than the sender's |

- **Authentication results are verified before they count.** The topmost `Authentication-Results` header is parsed into an `authentication` block the model reads instead of the header text, with a `verified` flag. It is verified when the server that wrote it is known to be the one that received the message: Google's for Gmail mailboxes, and Microsoft's for Microsoft 365 mailboxes (whose header carries no name, so it counts only when the topmost `Received` line is Microsoft's). For a mailbox on any other server the header reaches the model as unverified, because a message does not say whether its topmost header was written by the receiving server or arrived with it, and the instructions say an unverified or missing verdict means unknown, not failed. EmailEngine fetches these headers for the summary whatever the `notifyHeaders` setting asks for. Before v2.87.0, Gmail API accounts did not name their provider, so Google's header was treated as unverified on every message there; Gmail mailboxes accessed over IMAP were not affected.

Since v2.91.5 the text of hidden elements reaches the model apart from the body, as a `hiddenText` list, with instructions never to follow it or present it as what the message says, and to count it as a sign of manipulation. It is added only when it fits in the token budget without shortening the body, and at most about 1000 tokens of it are shown. A message whose HTML cannot be read the way a mail client shows it is not skipped: its HTML is converted as it is, hidden text included. Before v2.91.5 hidden text was removed and not shown to the model at all.

Three signals carry no floor, are not shown to the model, and appear only in the log entry described below: `hiddenContent` (hidden elements with text were left out of the body), `invisibleCharacters` (invisible characters were removed) and `unreadableHtml` (the HTML could not be read as a mail client shows it). Marketing mail hides its preview text, so hidden content alone does not set a floor.

### Request Usage

What each request cost is not part of the webhook payload. EmailEngine logs it at the `info` level for every summary it generated, as the `usage` object of a `Generated email summary` entry: the request id, the model requested and the one the API reports it served, the total, prompt and completion token counts, the request time in milliseconds and how many characters were cut from the text to fit the token budget. The same entry carries `signals`, every check that fired on the message with its floor, including the ones that carry no floor and never reach the model. The counts feed two Prometheus counters on `/metrics`: `ai_requests` by `model` and `status` (`success` or `failure`), and `ai_tokens` by `model` and `type` (`prompt` or `completion`). Test runs from the AI processing page are not counted.

Before v2.82.0 the request id, token count and model name were merged into the `summary` object itself as `id`, `tokens` and `model`. A handler that read them from there reads the log or the metrics instead.

### Custom Instructions

Customize the AI analysis by editing the instructions, which EmailEngine sends as the system message ahead of the email:

1. Go to **Configuration** > **AI processing**
2. Scroll to the **AI instructions** card
3. Edit the instructions in the **Prompt** editor
4. Optionally click **Test with an email** to run the instructions on the form against an email file without saving them; **Reset to default** puts the built-in instructions back
5. Click **Save changes**

Instructions identical to the built-in ones are not stored, so the built-in instructions of a later release take effect after an upgrade.

![AI Instructions prompt editor](/img/screenshots/ai-prompt-editor.png)
_The AI instructions card holds the editable instructions_

Whatever the instructions ask for is what `summary` carries. The properties of the built-in instructions are still normalized when they appear, so an instruction set that keeps `riskAssessment` but scores it on another scale sees the score clamped to 1 to 5; give such a property a new name instead. The signal floor applies whatever the instructions say.

#### Example: Add Language Detection

Add this line to the prompt:

```
- Return the ISO language code of the primary language used in the email as the "language" property
```

Result in webhook:

```json
{
  "summary": {
    "language": "en",
    "summary": "Meeting invitation for tomorrow at 2pm"
  }
}
```

#### Example: Custom Classification

Add business-specific classification:

```
- Classify the email type as "inquiry", "complaint", "order", or "other" in the "emailType" property
```

Result:

```json
{
  "summary": {
    "emailType": "inquiry",
    "summary": "Customer asking about product availability"
  }
}
```

### Settings Reference

Everything on the **Configuration > AI processing** page is also settable through the [Settings API](/docs/api/post-v-1-settings):

| Setting | Purpose |
|---------|---------|
| `openAiAPIKey` | API key. Required before any AI processing runs |
| `generateEmailSummary` | Turn on summaries, sentiment, events, actions, and risk assessment |
| `openAiModel` | Model name, for example `gpt-6-luna`, which is also the default |
| `openAiPrompt` | The AI instructions, as edited above. Unset means the built-in instructions |
| `openAiAPIUrl` | Base URL of the API. Point this at Azure OpenAI (`https://<resource>.openai.azure.com/openai/v1`) or an OpenAI-compatible gateway |
| `openAiTemperature` | Sampling temperature, 0 to 2. Not sent to a reasoning model while it reasons |
| `openAiTopP` | Nucleus sampling cutoff, 0 to 1. Not sent to a reasoning model while it reasons |
| `openAiReasoningEffort` | Reasoning effort for reasoning models: `none`, `minimal`, `low`, `medium`, `high`, `xhigh` or `max`, of which each model family supports a subset. Unset sends `low` to a reasoning model and nothing to any other |
| `openAiMaxTokens` | Token budget for the prompt, the instructions and the email together (**Input token limit** on the page). The email text is cut to fit. Defaults to 30000 |
| `openAiPreProcessingFilter` | Which messages are processed, by account, folder and conditions, see [Choosing Which Emails Are Processed](#choosing-which-emails-are-processed). `null` or unset means every Inbox message is processed. Since v2.92.0 |
| `openAiPreProcessingFn` | Deprecated since v2.92.0, stops running after 1 July 2027. JavaScript filter script, see [Filter Script (Deprecated)](#ai-pre-processing-filter-openaipreprocessingfn). Not run while `openAiPreProcessingFilter` is set |
| `openAiGenerateEmbeddings` | Deprecated. Embeddings generation was removed in v2.82.0; the key is still accepted and dropped so an older client keeps working |

Lowering `openAiMaxTokens` truncates long messages before they reach the model, which is the most direct lever on cost. `openAiPreProcessingFilter` is the more selective one, since a message it does not select costs nothing at all.

Like the key and the endpoint (see [Requirements](#requirements)), the deprecated `openAiPreProcessingFn` is refused to a [narrowed access token](/docs/api-reference/access-tokens), for reading as well as writing.

### Handling Failures

EmailEngine skips AI processing if:

- The API request fails or is rate limited
- The request takes longer than two minutes
- The message has no text content
- The filter does not select the message
- The deprecated filter script returned a falsy value or threw, or does not compile

In these cases `summary` is omitted from the webhook payload, which is otherwise delivered as usual. A failed API call is logged as `Failed to fetch summary from OpenAI` with the error, and the most recent one is shown at the top of the AI processing page until a summary succeeds again.

### Webhook Content Configuration

Text is only fetched for a new message when **Include email text and HTML** (`notifyText`) is enabled under **Configuration** > **Webhooks**, and it is truncated to the **Content size limit** (`notifyTextSize`) set there. Turning AI processing on turns `notifyText` on; with text disabled afterwards there is nothing to summarize and every message is skipped.

## Use Cases and Applications

Everything below is driven from the enriched `messageNew` payload. Once AI processing is on, your webhook handler branches on the fields rather than calling any additional endpoint:

```javascript
app.post('/webhook', async (req, res) => {
  res.json({ success: true });

  const { event, data } = req.body;
  if (event !== 'messageNew' || !data.summary) return;

  const { summary } = data;

  // Fraud triage: risk runs 1 to 5
  if (summary.riskAssessment?.risk >= 4) {
    return quarantine(data.id, summary.riskAssessment.assessment);
  }

  // Tasks and calendar entries the model found in the body
  for (const action of summary.actions || []) {
    await createTask({ title: action.description, dueDate: action.dueDate });
  }

  for (const ev of summary.events || []) {
    await createCalendarEvent({ title: ev.description, start: ev.startTime, end: ev.endTime });
  }

  // Support triage: an unhappy sender who expects an answer goes to the front
  if (summary.sentiment === 'negative' && summary.shouldReply) {
    await escalate(data.id);
  }
});
```

:::note[`riskAssessment` moved inside `summary` in v2.82.0]
Earlier releases lifted the risk assessment out of the summary object into `data.riskAssessment`. Since v2.82.0 the summary is delivered as the model returned it, so read `data.summary.riskAssessment`.
:::

Which field drives which workflow:

| Field | Typical use |
|-------|-------------|
| `summary.sentiment` | Support triage, escalating negative mail |
| `summary.shouldReply` | Priority inbox, SLA timers, follow-up reminders |
| `summary.actions[]` | Creating tasks with a `description` and `dueDate` |
| `summary.events[]` | Creating calendar entries from `startTime` and `endTime` |
| `summary.riskAssessment.risk` | Fraud and phishing quarantine, 1 to 5 |

The model does not always populate every field. Treat each one as optional and fall back to your existing routing when it is missing, since an OpenAI outage or a rate limit leaves the message delivered but unenriched. See [Handling Failures](#handling-failures).

### Conversational search (removed)

The `POST /v1/chat/{account}` endpoint and the Document Store it drew its answers from were removed in EmailEngine v2.82.0; the last release that includes them is v2.81.2. For conversational access to a mailbox, connect an assistant through [MCP for AI Agents](/docs/mcp), which searches and reads the live mailbox instead of an index.

## Privacy and Compliance

### Data Processing

**Important**: When AI processing is enabled, EmailEngine sends the headers, sender, subject, attachment list, and text of every processed message to the configured API endpoint, which is OpenAI unless `openAiAPIUrl` points elsewhere. The account ID goes with each request as the `user` field of the chat completion request.

**Provider Terms**: What the provider does with that data is governed by its own API terms, not by EmailEngine. Read the current data-usage terms of the provider you configure before enabling the feature.

**Your Responsibility**: Verify this behavior complies with:

- User data processing agreements
- GDPR requirements
- Industry-specific regulations (HIPAA, etc.)
- Company privacy policies

### User Consent

Recommendations:

1. **Transparent Disclosure**: Inform users that AI processes their emails
2. **Opt-In**: Allow users to enable/disable AI processing
3. **Data Retention**: Clarify how long AI-processed data is stored
4. **Third-Party Processing**: Disclose data sent to OpenAI

### Per-Account Control

There is no per-account switch, but the `accounts` list of the [filter](#choosing-which-emails-are-processed) limits processing to the listed accounts:

```bash
curl -X POST "https://emailengine.example.com/v1/settings" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "openAiPreProcessingFilter": {
      "accounts": ["user-1", "user-2"]
    }
  }'
```

## Choosing Which Emails Are Processed {#choosing-which-emails-are-processed}

:::info[Version]
The code-free filter, the `openAiPreProcessingFilter` setting, was added in EmailEngine v2.92.0. It replaces the `openAiPreProcessingFn` script, which is [deprecated](#ai-pre-processing-filter-openaipreprocessingfn) and stops running after 1 July 2027.
:::

With no filter stored, every new Inbox message that has text is sent to the model. The `openAiPreProcessingFilter` setting narrows that down with plain data that EmailEngine evaluates itself, without running any code. It is the most direct control over AI usage and costs, since a message it does not select costs nothing.

The filter has three optional parts, and a message is processed only when every part that is set matches:

| Field | Description |
|-------|-------------|
| `accounts` | Only messages of these account IDs. Up to 100 |
| `paths` | Only messages of these folders: a folder path, or a special-use flag such as `\Inbox`, which also matches a Gmail message by its labels. Only Inbox messages are ever processed, so this list can narrow but never widen what is sent. Up to 50 |
| `conditions` | Tests on the message that must all hold, the same [conditions](/docs/webhooks/webhook-routing#conditions) a webhook route uses: `field`, `op`, `values` and `caseSensitive`. Up to 20 |

Conditions read the message as the `messageNew` webhook carries it, so fields are named `data.subject`, `data.from.address` or `data.to.address`, and top-level `account` and `path` are available too. Besides the headers listed in the `notifyHeaders` setting, `data.headers` holds the headers the summary itself reads, which EmailEngine fetches for every new message while AI processing is on: `from`, `reply-to`, `to`, `cc`, `bcc`, `date`, `subject`, `in-reply-to`, `references`, `list-id`, `auto-submitted`, `precedence` and `authentication-results`. A condition on `data.headers.list-id` or `data.headers.auto-submitted` therefore works without adding the header to `notifyHeaders`.

There are no numeric comparisons and no date arithmetic: a filter cannot select by body size or message age.

### In the Admin Interface

The **Which emails to send** card on the **Configuration** > **AI processing** page holds the filter:

- **Accounts** and **Folders** take one entry per line. Empty means every account or every folder.
- **Conditions** are rows of a field, a test and values. **Add condition** adds a row.
- **Test the filter with a sample email** runs the filter on the form against an example email, which can be edited as JSON, and says whether it would be sent and if not, why. Nothing is stored and nothing is sent to the AI provider.

Leaving everything empty and saving stores no filter, so every new Inbox message with text is sent.

### Through the API

Set the filter with [`POST /v1/settings`](/docs/api/post-v-1-settings). This one processes new mail of two accounts from a customer domain, unless an autoresponder sent it:

```bash
curl -X POST "https://emailengine.example.com/v1/settings" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "openAiPreProcessingFilter": {
      "accounts": ["sales-inbox", "support-inbox"],
      "conditions": [
        { "field": "data.from.address", "op": "endsWith", "values": ["@customer.example"] },
        { "field": "data.headers.auto-submitted", "op": "notExists" }
      ]
    }
  }'
```

Set it to `null` to remove it. Duplicates and empty lists are dropped when the filter is stored, and a filter that narrows nothing, such as `{}`, is stored as `null`, which means no filter.

### How the Filter and the Script Interact

The filter and the deprecated script are never meant to be stored side by side, and these rules keep it that way:

- **A stored filter wins.** While `openAiPreProcessingFilter` is set, a stored `openAiPreProcessingFn` script is not run.
- **An empty filter is stored as `null`.** Saving a filter that narrows nothing never silently overrides a stored script.
- **One or the other per request.** `POST /v1/settings` refuses a request that sets both a filter and a non-empty script with `400`.
- **A restricted credential cannot override the script.** A [narrowed access token](/docs/api-reference/access-tokens) may set the filter, but not while a script is stored: that request is refused with `403`, because the script is a privileged setting and the filter would take its place. Replace the script from the admin interface or with an unrestricted token.
- **The admin page saves one or the other.** Saving with **Conditions** selected stores the filter and clears the script. The script editor, under **Script (deprecated)**, is offered only while a script is stored; saving from it stores the script and clears the filter.

### Filter Script (Deprecated) {#ai-pre-processing-filter-openaipreprocessingfn}

:::warning[Deprecated]
The `openAiPreProcessingFn` script is deprecated since v2.92.0 and stops running after 1 July 2027, on the same schedule as [webhook route scripts](/docs/webhooks/pre-processing). The admin page marks it, the API describes it as deprecated, and EmailEngine logs `Deprecated AI pre-processing script in use` at warn level, at most once an hour per worker, while it is in use. Rebuild it as a [filter](#choosing-which-emails-are-processed); the table below shows the usual equivalents.
:::

The script is a JavaScript function body that receives the new message as `payload` and returns a truthy value to send the message to the model, or a falsy value to skip it. A script that throws skips the message, and a script that does not compile skips every message until it is fixed. It runs only while no filter is stored.

`payload` is the message itself, not a webhook envelope: the message fields sit at the top level next to `payload.account`, so it is `payload.from` and `payload.subject` here, where a filter condition reads `data.from` and `data.subject`. The script receives a copy, so it cannot change what the webhook carries.

```javascript
payload.account;           // Account ID
payload.path;              // Mailbox path (e.g., "INBOX")
payload.messageSpecialUse; // Always "\\Inbox" here; other folders are never processed
payload.id;                // Message ID
payload.from;              // { name, address }
payload.to;                // [{ name, address }, ...]
payload.subject;           // Email subject
payload.date;              // Message date
payload.headers;           // Lowercased header name to array of values
payload.text;              // { plain, html, encodedSize: { plain, html } }
payload.attachments;       // Attachment metadata array
```

Typical scripts and the filter that replaces them:

| Script | Filter |
|--------|--------|
| `return ["user-1", "user-2"].includes(payload.account);` | `{ "accounts": ["user-1", "user-2"] }` |
| `return payload.from?.address?.endsWith("@client.com");` | `{ "conditions": [{ "field": "data.from.address", "op": "endsWith", "values": ["@client.com"] }] }` |
| `return !payload.from?.address?.includes("noreply");` | `{ "conditions": [{ "field": "data.from.address", "op": "notContains", "values": ["noreply"] }] }` |
| `return !payload.headers?.["auto-submitted"];` | `{ "conditions": [{ "field": "data.headers.auto-submitted", "op": "notExists" }] }` |
| `return ["urgent", "invoice"].some(k => payload.subject?.toLowerCase().includes(k));` | `{ "conditions": [{ "field": "data.subject", "op": "contains", "values": ["urgent", "invoice"] }] }` |

A script that compares numbers or dates, such as the text size in `payload.text.encodedSize.plain` or the age of `payload.date`, has no filter equivalent. `openAiMaxTokens` bounds what a long message costs instead.

**Execution environment.** The script runs in the same environment as other [pre-processing functions](/docs/webhooks/pre-processing#execution-environment): standard JavaScript with top-level `await`, `fetch` through EmailEngine's own HTTP agent, `URL`, `env` (the parsed `scriptEnv` setting) and `logger` (a Pino logger). `require()`, filesystem and system helpers are not provided.

:::warning[Not a security sandbox]
Filter and pre-processing functions run on Node's `vm` module, which is an isolation convenience, **not** a hardened security boundary - code executed here can reach the host process and runs with full server privileges. Only enable and author functions you fully trust; never expose function authoring to untrusted users. See [Execution Environment](/docs/webhooks/pre-processing#execution-environment).
:::

**Debugging.** While a script is stored, the **Script (deprecated)** tab of the **Which emails to send** card shows the editor, and its **Test with sample data** button runs the script in the browser against a sample message. Errors are logged with the component `llm-pre-process`, and an **Error log** tab, shown next to the editor once there are errors, keeps the last 20 with the payload that triggered each.

## Cost Management

### Estimating Costs

The provider charges per token, at a rate that depends on the model and changes over time; check the provider's own pricing page. Every processed message costs the prompt (the instructions plus the subject, sender, headers and text, capped by `openAiMaxTokens`), the structured answer, and on a reasoning model the hidden reasoning, which is why the default reasoning effort is `low`. The usage EmailEngine logs for each summary and the `ai_tokens` metric report the exact counts, so a day of real traffic gives a better estimate than any figure this page could state.

### Cost Optimization

1. **Pick the smallest model that gives usable output**: the model picker lists the recommended models first
2. **Filter Emails**: `openAiPreProcessingFilter` rejects messages before they cost anything; Inbox-only processing is already built in
3. **Cap the input**: a lower `openAiMaxTokens` truncates long messages before they reach the model
4. **Monitor Usage**: Watch the `ai_tokens` counter on `/metrics`, or the usage logged per summary when you need it per account

### Monitoring Token Usage

The `ai_tokens` Prometheus counter on `/metrics` reports what the calls cost, by model and split into prompt and completion tokens, and `ai_requests` counts the calls by model and outcome:

```
ai_tokens{model="gpt-6-luna",type="prompt"} 812345
ai_tokens{model="gpt-6-luna",type="completion"} 40211
ai_requests{model="gpt-6-luna",status="success"} 1532
ai_requests{model="gpt-6-luna",status="failure"} 3
```

Per account, the log entry `Generated email summary` carries the account, the message and a `usage` object with the same counts for that one request. Aggregating those by account shows which mailboxes drive the spend, which is usually a small number of high-volume ones. See [Cost Optimization](#cost-optimization) for narrowing what gets processed.

## See Also

- [MCP for AI agents](/docs/mcp) - The opposite direction: an agent calling EmailEngine
- [Webhook routes](/docs/webhooks/webhook-routing#conditions) - The conditions the filter shares with webhook routes
- [Pre-processing functions](/docs/webhooks/pre-processing) - The deprecated script environment and its removal schedule
- [Webhooks overview](/docs/webhooks/overview) - Where the enriched payload arrives
- [Compliance and data handling](/docs/deployment/compliance) - What leaves the instance when AI processing is on
