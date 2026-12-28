---
title: Web-Safe HTML and Markdown
sidebar_position: 5
description: "Fetch a message body as sanitized HTML that is ready to display, or as Markdown for a program to read, with quoted thread history folded or removed"
keywords:
  - web safe html
  - sanitize email html
  - display email
  - email to markdown
  - quoted text
  - remove email signature
  - webmail
  - inline images
---

# Web-Safe HTML and Markdown

Email HTML is not web page HTML. It arrives with unclosed tags, global stylesheets that leak into your layout, `cid:` image references a browser cannot resolve, and occasionally with scripts. Dropping it straight into a page breaks the page, and handing it to a program or a language model wastes most of the input on markup.

EmailEngine returns the text parts of a message as the server stores them, or one rendering made from them:

| Query parameter | Returns | Use it to |
| --- | --- | --- |
| [`webSafeHtml=true`](#requesting-web-safe-html) | Sanitized HTML with inline images embedded and quoted history folded behind one control | Show the message in a web page |
| [`textType=markdown`](#requesting-markdown) | Markdown made from the sanitized HTML | Store, search or classify the message, or give it to a language model |
| [`newContentOnly=true`](#keeping-only-the-new-content) | Either of the two without the quoted history, signatures and disclaimers | Read only what the sender wrote this time |

All three work on the [get message](/docs/api/get-v-1-account-account-message-message) and [message text](/docs/api/get-v-1-account-account-text-text) endpoints, and [messageNew webhooks](#in-webhooks) can carry the same renderings.

:::tip[Quick Example]

```bash
curl "https://emailengine.example.com/v1/account/example/message/AAAAAQAACnA?webSafeHtml=true" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN"
```

The response carries the processed markup in `text.html` and sets `text.webSafe` to `true`.
:::

## Requesting Web-Safe HTML

Add `webSafeHtml=true` to the [get message endpoint](/docs/api/get-v-1-account-account-message-message). It is a shorthand for three other parameters:

| Parameter | Value it sets | Effect |
| --- | --- | --- |
| `textType` | `*` | Include both the plain text and HTML bodies |
| `preProcessHtml` | `true` | Sanitize and repair the HTML |
| `embedAttachedImages` | `true` | Replace `cid:` references with data URIs |

An explicit `embedAttachedImages=false` alongside it is honored: the HTML is still sanitized and repaired, and the `cid:` references stay as they are, which keeps the response small. `textType` and `preProcessHtml` cannot be overridden this way.

**Response** (some fields outside `text` left out):

```json
{
  "id": "AAAAAQAACnA",
  "subject": "Re: Meeting Tomorrow",
  "from": {
    "name": "John Doe",
    "address": "john@example.com"
  },
  "text": {
    "id": "AAAAAQAACnCTkaExkaEykA",
    "encodedSize": {
      "plain": 237,
      "html": 331
    },
    "plain": "Works for me, see the agenda <https://example.com/agenda>.\n\n--\nJohn Doe\nSales manager, Example Inc.\n\nOn Mon, Oct 13, 2025 at 10:23 AM Jane Smith wrote:\n\n> Let's meet tomorrow at 10am. Please bring the slides and the Q4 numbers.\n",
    "html": "<div style=\"overflow: auto; contain: paint;\"><div><div>Works for me, see the <a href=\"https://example.com/agenda\" target=\"_blank\" rel=\"noopener noreferrer\">agenda</a>.</div><div>--<br>John Doe<br>Sales manager, Example Inc.</div><details class=\"ee-collapsed-thread\"><summary class=\"ee-collapsed-thread-toggle\"></summary><div class=\"gmail_quote\">On Mon, Oct 13, 2025 at 10:23 AM Jane Smith wrote:<blockquote>Let's meet tomorrow at 10am. Please bring the slides and the Q4 numbers.</blockquote></div></details></div></div>",
    "webSafe": true,
    "hasMore": false
  }
}
```

`text.plain` is the original plain text part. Only the HTML is processed.

### On the Message Text Endpoint {#on-the-message-text-endpoint}

The [message text endpoint](/docs/api/get-v-1-account-account-text-text) takes the same `webSafeHtml=true`, which is how you fetch a long body that the get message endpoint reported as `hasMore`. There it returns the one rendering in `html`, with `webSafe` and `hasMore` beside it, and no `plain`: when a message has no HTML part, the plain text one is rendered into HTML instead. The endpoint has no `embedAttachedImages`, so `cid:` references are left as they are.

`maxBytes`, on either endpoint, limits the text parts that are read, before they are rendered. When it cuts a part, the rendering is made from the shortened part and `hasMore` is `true`.

## What the Processing Does

:::info[Version]
The two-wrapper output, `rel="noopener noreferrer"` on links and the removal of SVG and MathML arrived in EmailEngine v2.84.2. Earlier versions return one wrapper that also carries the body's styles, set only `target="_blank"` on `a` elements, and keep inline SVG and MathML.
:::

### Sanitization

The HTML goes through [DOMPurify](https://github.com/cure53/DOMPurify). These are removed:

- **Scripts, embedding tags and form controls:** `script`, `iframe`, `frame`, `frameset`, `noframes`, `object`, `embed`, `applet`, `canvas`, `audio`, `video`, `noscript`, `dialog`, `template`, `form`, `input`, `button`, `select` and `textarea`
- **Document-level tags:** `title`, `meta`, `link`, `base` and `basefont`
- **Attributes:** event handlers, `action`, `formaction`, `popover` and `popovertarget`
- **Inline SVG and MathML**, whole, as the major webmail clients do, because the namespace confusion between the three languages is where most sanitizer bypasses have come from

A message whose markup nests more than about 1,000 levels deep, or that the sanitizer cannot process, is rendered as escaped plain text. So is a message whose HTML and plain text bodies together run past 2,097,152 characters.

### Structure and Styles

Unclosed and malformed markup is normalized into valid HTML. The result is a fragment rather than a full document, so you can inject it into a container element. It comes as two wrappers: an outer `<div style="overflow: auto; contain: paint;">`, and inside it a `<div>` with the sanitized styles of the message's own `body`. The outer element clips everything the message does, so a negative margin or a wide box-shadow stays inside it instead of painting over your page.

Stylesheets are inlined onto the elements they apply to with [juice](https://github.com/Automattic/juice), then the `style` tags are dropped, so an email's global rules do not reach the rest of your page. Only the first 256 KB of `style` text in a message is used. CSS properties that could break out of the container are removed, including `position`, `float`, `clear`, `zoom`, `clip`, `all`, `paint-order`, and the `animation-*`, `offset-*` and `scrollbar-*` families. Width and height constraints are removed from the body element, so the message cannot size the container you gave it.

### Links

Every `a` and `area` element gets `target="_blank"` and `rel="noopener noreferrer"`, whatever `rel` it came with. Without that, a sender's `rel="opener"` would hand the opened page a `window.opener` that can navigate the page showing the message.

### Inline Images

Images referenced by `cid:` in a `src`, `srcset` or `background` attribute are replaced with base64 data URIs, so they render without a second request. A `cid:` reference anywhere else, such as a link `href`, is left as it is. The attachments still appear in the `attachments` array with their metadata. See [Working with Attachments](/docs/receiving/attachments) for the difference between inline and downloadable attachments.

### Plain Text Messages

A message with no HTML part is converted from its plain text body, with quoted lines rendered as nested blockquotes in graduated shades of blue.

:::warning[Sanitized is not trusted]
Web-safe HTML is safe to render. It is not a guarantee about intent. The markup still comes from whoever sent the message, and anything DOMPurify permits, including the sender's own class names, survives. The collapse marker's class names are the one exception, see [Relabel, Do Not Trust](#relabel-do-not-trust).
:::

## Quoted Thread History

:::info[Version]
Folding quoted thread history requires EmailEngine v2.75.0 or later. Earlier versions return web-safe HTML without the collapse marker.
:::

A reply that quotes the entire conversation is mostly conversation: the two lines someone wrote sit on top of a wall of history. In web-safe HTML, EmailEngine finds the point where the sender stopped writing and wraps everything after it in a single element:

```html
<div>Works for me, see the <a href="https://example.com/agenda">agenda</a>.</div>
<div>--<br>John Doe<br>Sales manager, Example Inc.</div>
<details class="ee-collapsed-thread">
  <summary class="ee-collapsed-thread-toggle"></summary>
  <div class="gmail_quote">
    On Mon, Oct 13, 2025 at 10:23 AM Jane Smith wrote:
    <blockquote>Let's meet tomorrow at 10am. Please bring the slides and the Q4 numbers.</blockquote>
  </div>
</details>
```

Because `details` is closed by default, a message renders as what the sender wrote until the reader opens it. No JavaScript is required for the basic behavior. To have the history removed rather than folded, use [`newContentOnly`](#keeping-only-the-new-content).

EmailEngine's own message browser labels the control "Show quoted text". Only what the sender wrote is on screen:

![A reply in the message browser with the quoted thread folded behind a "Show quoted text" control](/img/screenshots/web-safe-html-collapsed.png)

Opening the control reveals the quoted message underneath:

![The same reply expanded, showing the quoted original message below the control](/img/screenshots/web-safe-html-expanded.png)

### The Marker Contract

| Class | Element | Purpose |
| --- | --- | --- |
| `ee-collapsed-thread` | `details` | Wraps the folded history |
| `ee-collapsed-thread-toggle` | `summary` | The control that opens and closes it |

The marker carries structure and class names, and nothing else. There is no label text and no styling.

The empty `summary` is deliberate. A renderer that knows about the marker supplies its own label, in its own wording and language. A renderer that strips unknown elements is left with the body it would have received anyway. If you display web-safe HTML without handling the marker, readers see a bare disclosure triangle with no text next to it, so supplying a label is the one thing worth doing.

### Rendering It

Label the summary and style it however your interface styles controls:

```javascript
container.querySelectorAll('details.ee-collapsed-thread > summary.ee-collapsed-thread-toggle').forEach(toggle => {
  const details = toggle.parentElement;
  const applyLabel = () => {
    toggle.textContent = details.open ? 'Hide quoted text' : 'Show quoted text';
  };

  applyLabel();
  details.addEventListener('toggle', applyLabel);
});
```

```css
.ee-collapsed-thread-toggle {
  display: inline-block;
  padding: 4px 10px;
  border: 1px solid #ddd;
  border-radius: 4px;
  background: white;
  cursor: pointer;
  user-select: none;
  /* The message brings its own fonts along, the control keeps yours */
  font-family: inherit;
  list-style: none;
}

/* Safari before it supported list-style on a summary */
.ee-collapsed-thread-toggle::-webkit-details-marker {
  display: none;
}
```

### Relabel, Do Not Trust {#relabel-do-not-trust}

Since v2.82.0 EmailEngine removes every class name that starts with `ee-collapsed-thread` from the sender's HTML before it is processed, so an element carrying the marker is always one EmailEngine added. In earlier versions a sender could write the same markup in their own HTML and it survived sanitization, which let a message fold whatever it chose to hide. Set the label on every match rather than only on empty ones, so the control always reads as one of your two labels whichever version produced the HTML. The example above does this: it assigns `textContent` unconditionally.

### When History Is Not Folded

Folding is conservative. It is skipped, and the message renders whole, when any of these hold:

- The message has nothing to fold, as the first message of a thread.
- Nothing would be left visible. A message that is only quoted history stays expanded, because folding it would leave a button and no message.
- The tail is shorter than 120 characters. Hiding two lines behind a click adds noise rather than removing it.
- The cut point falls inside a table, where a wrapper element cannot be placed without the HTML parser moving it out of the table.
- The HTML and plain text bodies together exceed 256K characters. Detection is skipped on very large messages to bound the work done per message.
- Only the plain text body could be analyzed while a usable HTML part exists. Generating the body from text there would fold the history at the cost of discarding the sender's real HTML.

Signatures are never folded. Only reply history, forwarded content, and disclaimers are, and only where detection was confident.

### Turning Folding Off

Folding can be turned off for the whole instance, which restores the previous output shape and skips the detection work on every message. It applies to webhook payloads and to API responses that ask for web-safe HTML alike. It does not affect `newContentOnly`, or Markdown, which never folds the history.

- **Admin interface:** check **Show the history expanded in sanitized HTML** in the **Payload contents** card under **Configuration** > **Webhooks**.
- **Settings API:** set `disableThreadCollapse` to `true` with [`POST /v1/settings`](/docs/api/post-v-1-settings). `null` clears the stored value.
- **Environment:** set `EENGINE_DISABLE_THREAD_COLLAPSE=true`.

```bash
curl -X POST "https://emailengine.example.com/v1/settings" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"disableThreadCollapse": true}'
```

The environment variable wins over the setting whenever it is set. The settings page then flags the field and does not save a value for it, so the pinned environment value is never copied into a stored setting that would outlive the variable. Each process reads the setting through a ten-second cache, so a changed setting takes effect within seconds and without a restart. The `disableThreadCollapse` setting was added in v2.86.0; before that the environment variable was the only switch.

## Requesting Markdown

:::info[Version]
`textType=markdown` was added in EmailEngine v2.97.0.
:::

`textType=markdown` returns the body as one Markdown rendering, for a program that reads the message rather than shows it. It is made from the web-safe HTML, so it is sanitized the same way, and it keeps the links, lists, tables and quotes that the plain text part loses, at a fraction of the size of the HTML:

```bash
curl "https://emailengine.example.com/v1/account/example/message/AAAAAQAACnA?textType=markdown" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN"
```

The `text` object of the response has `markdown` in place of `plain` and `html`:

```json
{
  "id": "AAAAAQAACnCTkaExkaEykA",
  "encodedSize": {
    "plain": 237,
    "html": 331
  },
  "markdown": "Works for me, see the [agenda](https://example.com/agenda).\n\\-\\-\nJohn Doe\nSales manager, Example Inc.\n\nOn Mon, Oct 13, 2025 at 10:23 AM Jane Smith wrote:\n\n> Let's meet tomorrow at 10am. Please bring the slides and the Q4 numbers.",
  "hasMore": false
}
```

On the message text endpoint, `markdown` and `hasMore` are at the top level of the response.

What to expect of the output:

| Content | In Markdown |
| --- | --- |
| Message text | Characters that would start Markdown syntax are escaped, as in `\-\-` above, so text from the sender never turns into structure |
| Quoted history | `>` quote blocks, never folded |
| Tables | A Markdown table when the table holds data; a table used for layout is read as the text of its cells, row by row |
| Links | Kept for `http`, `https` and `mailto` targets, otherwise only the text |
| Images | `![alt](src)`. An inline image keeps its `cid:` reference to an attachment, also when `embedAttachedImages=true` is set. Tracking images of one pixel are left out |
| Text hidden by its own style, such as the preview text of a newsletter | Left out |
| A message with no HTML part | Made from the plain text |

EmailEngine's own [MCP tools](/docs/mcp/tools#message-bodies) return message bodies in this form.

## Keeping Only the New Content

:::info[Version]
`newContentOnly` was added in EmailEngine v2.97.0.
:::

`newContentOnly=true` cuts the rendering down to what the sender wrote this time, for example to classify a reply without the thread under it. Set it together with `webSafeHtml=true` or `textType=markdown`:

```bash
curl "https://emailengine.example.com/v1/account/example/message/AAAAAQAACnA?textType=markdown&newContentOnly=true" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN"
```

The message from the previous section becomes:

```json
{
  "id": "AAAAAQAACnCTkaExkaEykA",
  "encodedSize": {
    "plain": 237,
    "html": 331
  },
  "markdown": "Works for me, see the [agenda](https://example.com/agenda).",
  "removed": {
    "quotes": true,
    "signature": true
  },
  "hasMore": false
}
```

| Field | `true` when |
| --- | --- |
| `removed.quotes` | Quoted reply or forward history was removed |
| `removed.signature` | A signature or a disclaimer was removed |

EmailEngine decides from the message itself what is new. Quoted history is found reliably and signatures less so, and a part it is not certain about is kept, so expect some signatures to stay. A message that would be left empty, such as a forward without a comment, keeps its content, and a message whose bodies together exceed 256K characters is not cut. In all of these cases `removed` says `false`.

The text parts are always returned as the server stores them: `text.plain`, which a `webSafeHtml=true` response also has, still holds the whole message, and a request with `newContentOnly=true` but no rendering is refused with `400`.

To see what the options do with a message of yours, open the account in the admin interface and click **Browse messages**. The message view switches between **Original**, **New content** and **Markdown** (since v2.97.0).

![A reply in the message browser with New content selected: the quoted thread and the signature are gone](/img/screenshots/web-safe-html-new-content.png)

## In Webhooks {#in-webhooks}

`messageNew` payloads can carry the same renderings. Enable them under **Email content** in the **Payload contents** card of **Configuration** > **Webhooks**, or through the Settings API:

![The Payload contents card with email text, sanitized HTML, Markdown and Keep only the new content selected](/img/screenshots/webhooks/webhook-payload-contents.png)

| Setting | Checkbox | Effect on `data.text` |
| --- | --- | --- |
| `notifyText` | **Include email text and HTML** | Adds `plain` and `html`. The settings below have no effect without it |
| `notifyWebSafeHtml` | **Sanitized HTML, for showing the message in a web page** | Replaces `html` with the web-safe version and sets `webSafe` to `true` |
| `notifyMarkdown` | **Markdown, for integrations and AI models** | Adds `markdown` beside the other parts. Since v2.97.0 |
| `notifyNewContentOnly` | **Keep only the new content** | Cuts the web-safe HTML and the Markdown down to the [new content](#keeping-only-the-new-content) and adds `removed`. Has no effect unless one of the two is on. Since v2.97.0 |

```bash
curl -X POST "https://emailengine.example.com/v1/settings" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "notifyText": true,
    "notifyWebSafeHtml": true,
    "notifyMarkdown": true
  }'
```

The collapse marker appears in the web-safe HTML here too, so a webhook consumer that renders message HTML handles it [the same way](#rendering-it). No field holds the original HTML while `notifyWebSafeHtml` is on; fetch it from the API without `webSafeHtml` if you need it.

Inline images of up to 2 MB encoded are embedded in the webhook body as data URIs. A larger image keeps its `cid:` reference, and a consumer that wants it fetches it from [the attachment endpoint](/docs/receiving/attachments). Before v2.82.0 the webhook body kept every reference as `cid:`.

The **Text size limit** (`notifyTextSize`) applies to each part, the renderings included. A part that was cut sets `text.hasMore` to `true`, and because embedded images count towards the limit, web-safe HTML can be cut where the original was not.

## See Also

- [Message Operations](/docs/receiving/message-operations#get-message-by-id) - Every parameter of the get message endpoint
- [Working with Attachments](/docs/receiving/attachments) - Inline images and downloadable files
- [messageNew webhook](/docs/webhooks/messagenew) - Payload structure for new message events
- [Settings reference](/docs/configuration/settings) - The `notify*` settings and `disableThreadCollapse`
- [MCP tools](/docs/mcp/tools#message-bodies) - The same Markdown bodies for an AI agent
