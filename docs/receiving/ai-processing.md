---
title: AI Processing
sidebar_position: 12
description: How EmailEngine sends incoming mail to an OpenAI-compatible model for summaries, sentiment, events, actions and a risk score, and what the messageNew payload then carries
---

# AI Processing

EmailEngine can send each new Inbox message to an OpenAI-compatible model and add the answer to the [`messageNew`](/docs/webhooks/messagenew) webhook as `summary`. With the built-in instructions the answer holds:

- a one-sentence summary
- the sentiment of the sender
- whether the sender expects a reply
- a risk score for fraud and phishing
- the events and the actions the email mentions

AI processing is off by default. It needs an API key for OpenAI, Azure OpenAI or another service with an OpenAI-compatible API.

:::tip[Looking for agent access instead?]
This page is about EmailEngine calling a model to process incoming mail. If you want the opposite - an AI assistant calling EmailEngine to search, read and send mail on demand - see [MCP for AI Agents](/docs/mcp).
:::

## Enable AI Processing

:::warning[Mail content leaves your server]
The headers, sender, subject, attachment list and text of every processed message are sent to the configured API. Check the provider's data handling terms first, see [Privacy and Compliance](#privacy-and-compliance).
:::

1. Open **Configuration** > **AI processing** in the admin interface (`/admin/config/ai`)
2. Turn on **Process new emails with AI**
3. In the **AI provider** card, enter the key in **API key**, and the base URL in **API endpoint** when the provider is not OpenAI
4. Pick a model in **Model**, or keep **Default**
5. Optionally narrow down the messages under **Which emails to send**, see [Choosing Which Emails Are Processed](#choosing-which-emails-are-processed)
6. Click **Save changes**

![The AI processing page with Process new emails with AI selected and the AI provider card: endpoint, API key and model](/img/screenshots/ai-config.png)
_The AI processing page with the switch, the AI provider card and the model picker_

The model reads the message text, which EmailEngine fetches for a new message only while **Include email text and HTML** (`notifyText`) is on under **Configuration** > **Webhooks**. Turning AI processing on, from this page or with `generateEmailSummary` in the Settings API, turns `notifyText` on as well. If you turn it off again afterwards, every message is skipped for having no text. The **Text size limit** (`notifyTextSize`) set there also limits what the model reads.

### Which Messages Are Processed

EmailEngine considers a new message when all of these hold:

- It is in the account's Inbox. Nothing from other folders is processed
- It has a text or HTML body
- It is not older than the account's `notifyFrom` date
- The [filter](#choosing-which-emails-are-processed), if one is stored, selects it

The model has two minutes to answer. The webhook is sent after that, with or without a `summary`.

### Model Selection

**Default** follows the built-in default model across upgrades, `gpt-6-luna` in v2.99.0. Leaving the `openAiModel` setting unset means the same. Pick a named entry to pin a model.

The **Model** field is a search box: type any part of a name or an ID and pick from the list, which has a one-line note on each known model and shows the recommended ones first. **Refresh models** fetches the list from the configured API and stores it, so the choices are what your key can use. Until the first refresh the list is a small built-in one.

Reading an email is short-context classification and summarization rather than deep reasoning, so the smallest recommended model is the reasonable starting point. Move up only if the results on your own mail are visibly worse than you need.

Reasoning models, GPT-5 and later, take a **Reasoning effort** (`openAiReasoningEffort`). Left at its default, EmailEngine sends `low` to such a model, which keeps the hidden reasoning that is billed as output short, and sends nothing to any other model. When a model does not support the chosen value, or the temperature or top-p set for it, EmailEngine repeats the request without that parameter.

## Choosing Which Emails Are Processed {#choosing-which-emails-are-processed}

:::info[Version]
The code-free filter, the `openAiPreProcessingFilter` setting, was added in EmailEngine v2.92.0. It replaces the `openAiPreProcessingFn` script, which is deprecated and stops running after 1 July 2027, see [Replacing a Filter Script](#ai-pre-processing-filter-openaipreprocessingfn).
:::

With no filter stored, every new Inbox message that has text is sent to the model. The `openAiPreProcessingFilter` setting narrows that down with plain data that EmailEngine evaluates itself, without running any code. A message the filter does not select costs nothing.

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

- **Accounts**: search by name, address or ID, or type an ID and press Enter. Empty means every account.
- **Folders**: shown only while the stored filter lists folders (since v2.96.1). Only Inbox messages are ever processed, so a folder list can only narrow that down; removing the folders sends from every account's Inbox.
- **Conditions**: **Add condition** adds a row with a **Field**, a **Test**, **Values** (one per line, any of them matches) and **Letter case**, as on a [webhook route](/docs/webhooks/webhook-routing#creating-a-new-route). An email is sent only when every condition holds.
- **Test the filter with a sample email** runs the filter on the server against an example email, which can be edited as JSON, and says whether it would be sent and if not, why. Nothing is stored and nothing is sent to the AI provider. The example is the message itself, so the sender is `from` in the editor, while a condition names it `data.from`.

![The Which emails to send card: one account, two conditions, and a test that does not send an email from a noreply address](/img/screenshots/ai-filter.png)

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

There is no switch in the account settings, so limiting AI processing to some accounts is a filter with only the `accounts` list.

To check the stored filter against an email over the API, use [`POST /v1/settings/aiFilter/check`](/docs/api/post-v-1-settings-aifilter-check) (since v2.99.0). `message` is the email as the `data` of a `messageNew` webhook carries it, with its `account` and folder `path` added. Nothing is sent to the AI provider:

```bash
curl -X POST "https://emailengine.example.com/v1/settings/aiFilter/check" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "message": {
      "account": "sales-inbox",
      "path": "INBOX",
      "subject": "Hello",
      "from": { "address": "jane@example.net" }
    }
  }'
```

```json
{
  "matches": false,
  "hasFilter": true,
  "processingEnabled": true,
  "reason": "condition 1 does not hold: data.from.address ends with \"@customer.example\""
}
```

`processingEnabled` tells whether AI processing is on and has an API key; no email is processed while it is `false`. With no filter stored, `hasFilter` is `false` and every email matches. While a filter script is in use the request answers `400`.

Set `openAiPreProcessingFilter` to `null` to remove the filter. Duplicates and empty lists are dropped when the filter is stored, and a filter that narrows nothing, such as `{}`, is stored as `null`, which means no filter.

### Replacing a Filter Script {#ai-pre-processing-filter-openaipreprocessingfn}

Before v2.92.0 the messages to process were chosen by a JavaScript filter script, the `openAiPreProcessingFn` setting. The script is deprecated since v2.92.0 and stops running after 1 July 2027, on the same schedule as [webhook route scripts](/docs/webhooks/webhook-routing#moving-from-scripts-to-the-event-filter). While one is in use, EmailEngine logs `Deprecated AI pre-processing script in use` at warn level, at most once an hour per worker, and the **Which emails to send** card offers a **Script (deprecated)** tab beside **Conditions**.

To replace a script, open the card, stay on **Conditions**, build the filter, test it, and save: saving with **Conditions** selected stores the filter and clears the script. Over the API, set `openAiPreProcessingFilter` with an unrestricted token. The rules that keep the two from being stored side by side:

- A stored filter wins: while `openAiPreProcessingFilter` is set, a stored script is not run.
- A filter that narrows nothing is stored as `null`, so saving an empty filter never silently overrides a script.
- `POST /v1/settings` refuses a request that sets both a filter and a non-empty script with `400`.
- A [narrowed access token](/docs/api-reference/access-tokens) cannot set the filter while a script is stored (`403`), because the script is a privileged setting and the filter would take its place.

The script read the message at the top level of `payload` (`payload.from`, `payload.subject`), where a condition names the same fields `data.from` and `data.subject`. Typical scripts and the filter that replaces them:

| Script | Filter |
|--------|--------|
| `return ["user-1", "user-2"].includes(payload.account);` | `{ "accounts": ["user-1", "user-2"] }` |
| `return payload.from?.address?.endsWith("@client.com");` | `{ "conditions": [{ "field": "data.from.address", "op": "endsWith", "values": ["@client.com"] }] }` |
| `return !payload.from?.address?.includes("noreply");` | `{ "conditions": [{ "field": "data.from.address", "op": "notContains", "values": ["noreply"] }] }` |
| `return !payload.headers?.["auto-submitted"];` | `{ "conditions": [{ "field": "data.headers.auto-submitted", "op": "notExists" }] }` |
| `return ["urgent", "invoice"].some(k => payload.subject?.toLowerCase().includes(k));` | `{ "conditions": [{ "field": "data.subject", "op": "contains", "values": ["urgent", "invoice"] }] }` |

A script that compared numbers or dates, such as the text size or the age of the message, has no filter equivalent. `openAiMaxTokens` bounds what a long message costs instead.

## The Webhook Payload {#webhook-enhancement}

The answer is in the `summary` object of the `messageNew` data. With the built-in instructions it looks like this:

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
        "risk": 1,
        "signals": []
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

| Property | Type | Description |
|----------|------|-------------|
| `summary.summary` | string | One sentence saying what the sender wants or informs about |
| `summary.sentiment` | string | `positive`, `neutral` or `negative`: the tone of the sender towards the recipient |
| `summary.shouldReply` | boolean | Whether the sender expects a reply |
| `summary.riskAssessment.risk` | integer | Fraud and malware risk from 1 (no concern) to 5 (almost certainly fraud or malware) |
| `summary.riskAssessment.assessment` | string | What raised the score. Present when the risk is above 1 |
| `summary.riskAssessment.signals` | array | The [signals](#signals) EmailEngine's own checks found, empty when there are none |
| `summary.events[]` | array | Events with a date or time: `description`, `type` (`meeting`, `appointment`, `deadline` or `event`), `startTime`, and `endTime` and `location` when the email states them |
| `summary.actions[]` | array | What the recipient is asked to do: `description`, and `dueDate` when the email states a deadline |

Dates and times are ISO 8601 without a timezone, as local time at the sender, and a date alone when only the day is known. Text is in English whatever language the email uses, unless your [own instructions](#custom-instructions) say otherwise.

The object is delivered as the model returned it, with the [signals](#signals) added to the risk assessment. The properties above are checked on the way, and a value that does not fit is dropped rather than passed on. Properties that [custom instructions](#custom-instructions) add are passed on cut to size: text to 1000 characters, lists to 50 entries, nesting to four levels.

A message with a risk above 1 looks like this:

```json
{
  "summary": {
    "summary": "The sender asks for an urgent payment of the attached invoice.",
    "sentiment": "neutral",
    "shouldReply": true,
    "riskAssessment": {
      "risk": 4,
      "assessment": "Checks run on the message found: executableAttachment: \"invoice.pdf.exe\".",
      "signals": ["executableAttachment", "replyToMismatch"]
    }
  }
}
```

The score is meant for scams and phishing. It is less useful against ordinary spam.

:::note[`riskAssessment` moved inside `summary` in v2.82.0]
Earlier releases lifted the risk assessment out of the summary object into `data.riskAssessment`, and added the request ID, token count and model name to `summary` as `id`, `tokens` and `model`. Since v2.82.0 read `data.summary.riskAssessment`, and take the usage from the [log or the metrics](#usage-and-cost).
:::

### Using the Answer

Treat every property as optional and fall back to your existing routing when it is missing, since an outage or a rate limit at the provider leaves the message delivered without a `summary`:

```javascript
app.post('/webhook', async (req, res) => {
  const { event, data } = req.body;

  if (event === 'messageNew' && data.summary) {
    await useSummary(data);
  }

  res.json({ success: true });
});

async function useSummary(data) {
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
}
```

### When There Is No Summary {#handling-failures}

`summary` is left out of the webhook, which is otherwise delivered as usual, when:

- The message is not one of [those considered](#which-messages-are-processed), or the filter does not select it
- The API request fails, is rate limited, or takes longer than two minutes
- A deprecated filter script is in use and returned a falsy value, threw, or does not compile

A failed API call is logged as `Failed to fetch summary from OpenAI` with the error, and the most recent one is shown at the top of the AI processing page until a summary succeeds again.

## What the Model Sees, and What Is Checked First {#what-the-model-sees-and-what-is-checked-first}

The model gets the decoded subject, sender and date, the headers that identify the message and carry the receiving server's authentication results, the attachment list without the content of the files, and the text.

Incoming mail is untrusted input, and a sender can write text meant for the model rather than for the reader. EmailEngine therefore checks the message before and after the model's turn.

### Signals

Signals are collected in code, on the full message, and passed to the model as facts it must not argue with. They are also applied as a floor on the risk score after the answer, so a message that talks the model into "risk 1" still scores a 4 when it carries an executable:

| Signal | Floor | What it means |
|--------|-------|---------------|
| `executableAttachment` | 4 | An attachment that runs when opened, by extension (including double extensions such as `invoice.pdf.exe`) or by content type |
| `lookalikeDomain` | 4 | A link to a domain that mixes scripts to imitate another, such as a Cyrillic letter inside `paypal.com`, in unicode or punycode |
| `linkTargetMismatch` | 3 | Link text that names one host while the link goes to another, image alt text included |
| `scriptableAttachment` | 3 | An HTML or SVG attachment, which a browser runs code from |
| `displayNameAddressMismatch` | 3 | A display name that reads as an address on another domain than the sender's |
| `authenticationFailed` | 3 | A verified SPF, DKIM or DMARC failure |
| `replyToMismatch` | 2 | A Reply-To address on another domain than the sender's |

Three signals carry no floor, are not shown to the model, and appear only in the [log entry](#usage-and-cost): `hiddenContent` (hidden elements with text were left out of the body), `invisibleCharacters` (invisible characters were removed) and `unreadableHtml` (the HTML could not be read as a mail client shows it). Marketing mail hides its preview text, so hidden content alone does not set a floor.

### Hidden Text

The body the model reads is what the recipient sees. When the message has an HTML part, that part is what is read. Elements a mail client does not render (`display:none`, `visibility:hidden`, fonts below a pixel, zero opacity, the `hidden` attribute, scripts, styles, comments) are left out of it, and zero-width and bidirectional control characters are removed.

Since v2.91.5 the text of hidden elements reaches the model apart from the body, as a `hiddenText` list, with instructions never to follow it or present it as what the message says, and to count it as a sign of manipulation. It is added only when it fits in the token budget without shortening the body, and at most about 1000 tokens of it are shown. Earlier versions removed it.

### Authentication Results

The topmost `Authentication-Results` header is parsed into an `authentication` block with a `verified` flag, which the model reads instead of the header text. It counts as verified only when the server that wrote it is known to be the one that received the message:

- **Gmail mailboxes**, when Google wrote the header. Before v2.87.0 this did not work for Gmail API accounts, only for Gmail over IMAP.
- **Microsoft 365 mailboxes**, when the topmost `Received` line is Microsoft's, because Microsoft's header names no server.

For a mailbox on any other server the header reaches the model as unverified, because a message does not say whether its topmost header was written by the receiving server or arrived with it. The instructions say an unverified or missing verdict means unknown, not failed.

## Custom Instructions

Customize the AI analysis by editing the instructions, which EmailEngine sends as the system message ahead of the email:

1. Go to **Configuration** > **AI processing**
2. Scroll to the **AI instructions** card
3. Edit the instructions in the **Prompt** editor
4. Optionally click **Test with an email** and choose an `.eml` file, which runs the model on it with the values on the form, saved or not. **Reset to default** puts the built-in instructions back
5. Click **Save changes**

Instructions identical to the built-in ones are not stored, so the built-in instructions of a later release take effect after an upgrade.

![The AI instructions card with the prompt editor and the Test with an email button](/img/screenshots/ai-prompt-editor.png)
_The AI instructions card holds the editable instructions_

The instructions have to say which JSON properties to return. Whatever the instructions ask for is what `summary` carries. The properties of the built-in instructions are still normalized when they appear, so an instruction set that keeps `riskAssessment` but scores it on another scale sees the score clamped to 1 to 5; give such a property a new name instead. The signal floor applies whatever the instructions say.

### Example: Add Language Detection

Add this line to the prompt:

```text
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

### Example: Custom Classification

Add business-specific classification:

```text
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

## Settings Reference

Everything on the **Configuration** > **AI processing** page is also settable through the [Settings API](/docs/api/post-v-1-settings):

| Setting | Purpose |
|---------|---------|
| `openAiAPIKey` | API key. Nothing is processed without one |
| `generateEmailSummary` | Turn on summaries, sentiment, events, actions, and risk assessment |
| `openAiModel` | Model name, for example `gpt-6-luna`, which is also the default |
| `openAiPrompt` | The AI instructions, as edited above. Unset means the built-in instructions |
| `openAiAPIUrl` | Base URL of the API. Point this at Azure OpenAI (`https://<resource>.openai.azure.com/openai/v1`) or an OpenAI-compatible gateway |
| `openAiTemperature` | Sampling temperature, 0 to 2. Not sent to a reasoning model while it reasons |
| `openAiTopP` | Nucleus sampling cutoff, 0 to 1. Not sent to a reasoning model while it reasons |
| `openAiReasoningEffort` | Reasoning effort for reasoning models: `none`, `minimal`, `low`, `medium`, `high`, `xhigh` or `max`, of which each model family supports a subset. Unset sends `low` to a reasoning model and nothing to any other |
| `openAiMaxTokens` | Token budget for the prompt, the instructions and the email together (**Input token limit** on the page). The email text is cut to fit. Defaults to 30000 |
| `openAiPreProcessingFilter` | Which messages are processed, by account, folder and conditions, see [Choosing Which Emails Are Processed](#choosing-which-emails-are-processed). `null` or unset means every Inbox message is processed. Since v2.92.0 |
| `openAiPreProcessingFn` | Deprecated since v2.92.0, stops running after 1 July 2027. The JavaScript filter script that `openAiPreProcessingFilter` replaces, see [Replacing a Filter Script](#ai-pre-processing-filter-openaipreprocessingfn). Not run while `openAiPreProcessingFilter` is set |
| `openAiGenerateEmbeddings` | Deprecated. Embeddings generation was removed in v2.82.0; the key is still accepted and dropped so an older client keeps working |

`openAiAPIKey`, `openAiAPIUrl` and the deprecated `openAiPreProcessingFn` are refused to a [narrowed access token](/docs/api-reference/access-tokens), so only an unrestricted token or the admin interface can change where the key is sent.

## Usage and Cost

The provider charges per token, at a rate that depends on the model and changes over time; check the provider's own pricing page. A processed message costs the prompt (the instructions, headers and text, up to `openAiMaxTokens`), the answer, and on a reasoning model the hidden reasoning. EmailEngine reports the counts, so a day of real traffic gives a better estimate than a calculation.

In the log, the `info` entry `Generated email summary` is written for every summary, with the account and message ID, every signal that fired, and a `usage` object: the request ID, the model requested and the one that served it, the total, prompt and completion tokens, the request time in milliseconds, and how many characters were cut from the text to fit the token budget. Aggregate these by account to see which mailboxes drive the cost.

On `/metrics`, two Prometheus counters cover the whole instance. Test runs from the AI processing page are not counted:

```text
ai_tokens{model="gpt-6-luna",type="prompt"} 812345
ai_tokens{model="gpt-6-luna",type="completion"} 40211
ai_requests{model="gpt-6-luna",status="success"} 1532
ai_requests{model="gpt-6-luna",status="failure"} 3
```

To spend less, from the most to the least effective:

1. **Filter the emails.** A message `openAiPreProcessingFilter` does not select costs nothing
2. **Use the smallest model that gives usable output.** The model picker lists the recommended ones first
3. **Cap the input.** A lower `openAiMaxTokens` shortens long messages before they reach the model

## Privacy and Compliance

EmailEngine sends the headers, sender, subject, attachment list, and text of every processed message to the configured API endpoint, which is OpenAI unless `openAiAPIUrl` points elsewhere. The account ID goes with each request as the `user` field of the chat completion request. EmailEngine keeps the answer only as part of the webhook delivery.

What the provider does with the data is governed by its own API terms, not by EmailEngine. Before you turn the feature on, check that sending mail content to the provider is covered by your agreements with the account owners and by the regulations that apply to you, such as GDPR or HIPAA, and tell the account owners that a third party processes their mail. To include only accounts whose owners agreed, list them in the `accounts` of the [filter](#choosing-which-emails-are-processed).

See [Compliance and data handling](/docs/deployment/compliance) for the other places data goes.

## Removed Features

The `POST /v1/chat/{account}` endpoint, the Document Store it drew its answers from, and embeddings generation were removed in EmailEngine v2.82.0; the last release that includes them is v2.81.2. For conversational access to a mailbox, connect an assistant through [MCP for AI Agents](/docs/mcp), which searches and reads the live mailbox instead of an index.

## See Also

- [MCP for AI agents](/docs/mcp) - The opposite direction: an agent calling EmailEngine
- [Webhook routes](/docs/webhooks/webhook-routing#conditions) - The conditions the filter shares with webhook routes
- [Webhooks overview](/docs/webhooks/overview) - Where the enriched payload arrives
- [Compliance and data handling](/docs/deployment/compliance) - What leaves the instance when AI processing is on
- [Google's AI Rules and API Quotas](/docs/accounts/gmail/google-ai-rules) - What Google requires from 1 February 2027 when AI reads the mail of Gmail API accounts
