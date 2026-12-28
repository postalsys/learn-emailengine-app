---
title: Email Templates
sidebar_position: 6
description: Store subjects and bodies in EmailEngine, fill them in with Handlebars when a message is sent, and look up the template syntax and every helper
---

# Email Templates

A stored template holds a subject, an HTML body, a plain-text body and a preview text. A submission that names the template by its ID gets that content, filled in with the values the submission supplies. The wording then lives in EmailEngine, where it can be edited without changing your application.

```bash
curl -XPOST "https://emailengine.example.com/v1/account/example/submit" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "to": { "name": "Alice", "address": "alice@example.com" },
    "template": "AAABgUIbuG0AAAAE",
    "render": {
      "params": {
        "firstName": "Alice",
        "companyName": "Acme Corp"
      }
    }
  }'
```

## Creating Templates

A template belongs to one account or is public. An account's template can be used by that account only; naming it for another account is refused with `404` and the code `TemplateNotFound`. A public template can be used by every account.

### In the Admin Interface

1. Open **Templates** in the side menu for a public template. For a template of one account, open the account's page and follow the **Email templates** link.
2. Click **Create template**.
3. In the **Template** card, enter a **Name** and, if you like, a **Description**.
4. In the **Message** card, enter the **Subject** and the **Preview text**, choose HTML or Markdown under **Write the body in**, and write the body on the **HTML** and **Plain text** tabs.
5. Click **Create template**.

![The template form: name and description in the Template card, and subject, preview text and an HTML body that uses params.name in the Message card](/img/screenshots/template-editor.png)
*The form of a stored template, opened with **Edit template**. The form for a new template is the same, with a **Create template** button*

The template's page shows its **Template ID**, which a submission refers to. **Send test email** on the same page renders the template with values you enter and sends it to an address of your choice.

![The Templates page listing two templates with their descriptions](/img/screenshots/templates-list.png)
*The list of public templates*

### Over the API

```bash
curl -XPOST "https://emailengine.example.com/v1/templates/template" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "account": null,
    "name": "Welcome Email",
    "description": "Welcome new users to the platform",
    "format": "html",
    "content": {
      "subject": "Welcome to {{params.companyName}}!",
      "text": "Hello {{params.firstName}},\n\nWelcome to {{params.companyName}}!",
      "html": "<h1>Hello {{params.firstName}}</h1><p>Welcome!</p>",
      "previewText": "Your account is ready"
    }
  }'
```

```json
{
  "created": true,
  "account": null,
  "id": "AAABgUIbuG0AAAAE"
}
```

| Field | Required | Description |
|-------|----------|-------------|
| `account` | Yes | The account ID the template belongs to, or `null` for a public template |
| `name` | Yes | Display name, up to 256 characters |
| `description` | No | Free text |
| `format` | No | What `content.html` holds: `html` (the default) or `markdown`, which is converted to HTML when the message is sent |
| `content.subject` | No | Subject line |
| `content.text` | No | Plain-text body. Without it, the text part is generated from the HTML |
| `content.html` | No | HTML body, or Markdown when `format` is `markdown` |
| `content.previewText` | No | The line mail clients show after the subject in the message list. Added to the HTML body as a hidden block |

## Sending with a Template

Set `template` to the ID and put the values into `render.params`, as in the example at the top of the page. All other submission fields, such as `attachments`, `replyTo` or `sendAt`, work as usual.

- The template's `subject`, `text`, `html` and `previewText` replace the same fields of the request. A field that the template does not have keeps the value from the request.
- The template's stored `format` applies, and overrides a `render.format` in the request.
- A placeholder with no value renders as an empty string.
- A template that cannot be rendered, for example because a block is not closed, fails the request with `422` and a message that names the field, such as `Failed rendering html template`.

Whether the placeholders are filled in depends on `render`:

| Request | Template with an HTML body | Template without one |
|---------|----------------------------|----------------------|
| `render` with or without `params` | Rendered | Rendered |
| No `render` | Rendered, with no `params` | Sent as it is, placeholders included |
| `"render": false` | Sent as it is (since v2.82.1, rendered before that) | Sent as it is |

In a [mail merge](/docs/sending/mail-merge#using-a-stored-template) each entry carries its own `params`, and `render` is not accepted.

## Template Syntax

Templates use [Handlebars](https://handlebarsjs.com/) for dynamic content. EmailEngine registers additional helpers that follow the names and semantics of [SendGrid's dynamic templates](https://docs.sendgrid.com/for-developers/sending-email/using-handlebars), so a template written for SendGrid renders the same way here. The same syntax works without a stored template: the `subject`, `text`, `html` and `previewText` of a submission are rendered when it carries `render`, and in a [mail merge](/docs/sending/mail-merge#personalization) for each entry that carries `params`.

### Variables

```handlebars
Hello {{params.firstName}} {{params.lastName}}!
```

Your own values are always under `params`: a value sent as `"firstName"` is `{{params.firstName}}` in the template, and `{{firstName}}` renders as nothing.

| Variable | Value |
|----------|-------|
| `{{params.*}}` | The values of the submission |
| `{{account.name}}`, `{{account.email}}` | Name and address of the sending account |
| `{{service.url}}` | The `serviceUrl` setting, or the `baseUrl` of the submission |
| `{{rcpt.unsubscribeUrl}}`, `{{rcpt.address}}`, `{{rcpt.name}}` | The recipient and a signed unsubscribe link. Only in a mail merge that names a [`listId`](/docs/sending/deliverability/suppression-lists) |

### Escaping

| Where | `{{value}}` | `{{{value}}}` |
|-------|-------------|---------------|
| `subject`, `text` | Inserted as it is | Inserted as it is |
| `html` as HTML, `previewText` | HTML is escaped | Inserted as HTML |
| `html` as Markdown | HTML and Markdown syntax are escaped | Inserted as Markdown |

Use triple braces only with values you trust, because their markup becomes part of the message. To write literal braces, put a backslash in front: `\{{not a placeholder}}`.

### Conditionals

Use `if`/`else` for conditional content:

```handlebars
<p>Hello {{params.firstName}},</p>

{{#if params.isPremium}}
  <p>Welcome to our premium tier! You have access to all features.</p>
{{else}}
  <p>Welcome! Upgrade to premium for additional features.</p>
{{/if}}
```

### Loops

Iterate over arrays with `each`:

```handlebars
<h2>Your order:</h2>
<ul>
{{#each params.items}}
  <li>{{this.name}} - ${{this.price}}</li>
{{/each}}
</ul>

<p>Total: ${{params.total}}</p>
```

With data:

```json
{
  "params": {
    "items": [
      { "name": "Product A", "price": "29.99" },
      { "name": "Product B", "price": "39.99" }
    ],
    "total": "69.98"
  }
}
```

Inside a loop these variables are available:

| Variable | Value |
|----------|-------|
| `{{this}}` | The current item |
| `{{@index}}` | Position of the item, starting from 0 |
| `{{@first}}`, `{{@last}}` | `true` for the first and the last item |
| `{{@root.params.*}}`, `{{@root.service.url}}` | The top-level variables, which a loop otherwise hides |

```handlebars
{{#each params.orders}}
  <div{{#if @last}} class="last"{{/if}}>
    <p>Order #{{this.id}} for {{@root.params.customerName}}</p>
  </div>
{{/each}}
```

### Other Built-in Blocks

```handlebars
{{! This comment is not part of the message }}

{{#unless params.isSubscribed}}
  <p>Subscribe to our newsletter!</p>
{{/unless}}

{{#with params.user}}
  <p>{{firstName}} {{lastName}}</p>
  <p>{{email}}</p>
{{/with}}
```

### Helpers

These helpers are added to the ones Handlebars has. The first six are blocks and take an optional `{{else}}`.

| Helper | Renders the block or returns | Example |
|--------|------------------------------|---------|
| `equals` | When both values are equal. `1` and `"1"` count as equal | `{{#equals params.status "active"}}...{{/equals}}` |
| `notEquals` | When the values differ | `{{#notEquals params.role "admin"}}...{{/notEquals}}` |
| `greaterThan` | When the first number is larger. A value that is not a number is never larger | `{{#greaterThan params.score 90}}...{{/greaterThan}}` |
| `lessThan` | When the first number is smaller. A value that is not a number is never smaller | `{{#lessThan params.stock 10}}...{{/lessThan}}` |
| `and` | When no value is missing, empty, `0` or `false`. Takes any number of values | `{{#and params.a params.b}}...{{/and}}` |
| `or` | When at least one value is not missing, empty, `0` or `false`. Takes any number of values | `{{#or params.a params.b}}...{{/or}}` |
| `insert` | The value, or the default when it is missing, empty, `0` or `false` | `{{insert params.firstName "default=Customer"}}` |
| `length` | The number of items in an array | `{{length params.items}}` |
| `formatDate` | A [formatted date](#date-formatting) | `{{formatDate params.date "MMM D, YYYY"}}` |

```handlebars
{{#equals params.status "active"}}
  <p>Your account is active.</p>
{{else}}
  <p>Your account is inactive.</p>
{{/equals}}
```

A helper that returns a value can be used inside another one, in parentheses:

```handlebars
{{#greaterThan (length params.items) 10}}
  <p>You have {{length params.items}} items in your cart.</p>
{{/greaterThan}}
```

### Date Formatting

`{{formatDate date format offset}}` writes a date in the given format.

| Argument | Description |
|----------|-------------|
| `date` | An ISO 8601 string or a millisecond timestamp. Anything that cannot be read as a date renders as an empty string |
| `format` | [Moment.js format tokens](https://momentjs.com/docs/#/displaying/format/); the common ones are listed below. Text in square brackets is copied as it is. Without a format the output is ISO 8601 |
| `offset` | Offset from UTC, as `"+0200"`, `"-05:00"` or a number of minutes. Without it the date is written in UTC |

Month and weekday names are always in English.

| Token | Writes | Example |
|-------|--------|---------|
| `YYYY` | 4-digit year | 2025 |
| `YY` | 2-digit year | 25 |
| `MMMM` | Full month name | January |
| `MMM` | Short month name | Jan |
| `MM` | Month number (padded) | 01 |
| `DD` | Day of month (padded) | 05 |
| `D` | Day of month | 5 |
| `dddd` | Full weekday name | Monday |
| `ddd` | Short weekday name | Mon |
| `HH` | Hour (24h, padded) | 14 |
| `hh` | Hour (12h, padded) | 02 |
| `h` | Hour (12h) | 2 |
| `mm` | Minutes (padded) | 05 |
| `ss` | Seconds (padded) | 09 |
| `A` | AM/PM | PM |
| `a` | am/pm | pm |
| `ZZ` | Timezone offset | +0000 |

With `params.date` set to `2025-01-15T14:30:00.000Z`:

| Template | Output |
|----------|--------|
| `{{formatDate params.date "MMMM D, YYYY"}}` | January 15, 2025 |
| `{{formatDate params.date "dddd, MMMM D [at] h:mm A"}}` | Wednesday, January 15 at 2:30 PM |
| `{{formatDate params.date "YYYY-MM-DD HH:mm" "-0500"}}` | 2025-01-15 09:30 |

## Example: Order Confirmation

The subject:

```handlebars
Order #{{params.orderNumber}} confirmed
```

The HTML body, with a loop over the ordered items:

```handlebars
<p>Hello {{insert params.customerName "default=there"}},</p>
<p>Your order <strong>#{{params.orderNumber}}</strong> is confirmed.</p>

<table style="width: 100%; border-collapse: collapse;">
  <tr>
    <th style="padding: 10px; text-align: left;">Item</th>
    <th style="padding: 10px; text-align: right;">Qty</th>
    <th style="padding: 10px; text-align: right;">Price</th>
  </tr>
  {{#each params.items}}
  <tr>
    <td style="padding: 10px;">{{this.name}}</td>
    <td style="padding: 10px; text-align: right;">{{this.quantity}}</td>
    <td style="padding: 10px; text-align: right;">${{this.price}}</td>
  </tr>
  {{/each}}
</table>

<p>Estimated delivery: {{formatDate params.deliveryDate "dddd, MMMM D"}}</p>

{{#if params.trackingUrl}}
<p><a href="{{params.trackingUrl}}">Track your order</a></p>
{{/if}}
```

The values in the submission:

```json
{
  "render": {
    "params": {
      "customerName": "Alice",
      "orderNumber": "12345",
      "items": [
        { "name": "Product A", "quantity": 1, "price": "29.99" },
        { "name": "Product B", "quantity": 2, "price": "39.99" }
      ],
      "deliveryDate": "2025-01-20",
      "trackingUrl": "https://tracking.example.com/1Z999AA10123456784"
    }
  }
}
```

## Managing Templates over the API

| Operation | Endpoint |
|-----------|----------|
| [Create a template](/docs/api/post-v-1-templates-template) | `POST /v1/templates/template` |
| [List templates](/docs/api/get-v-1-templates) | `GET /v1/templates` |
| [Get a template with its content](/docs/api/get-v-1-templates-template-template) | `GET /v1/templates/template/{template}` |
| [Update a template](/docs/api/put-v-1-templates-template-template) | `PUT /v1/templates/template/{template}` |
| [Delete a template](/docs/api/delete-v-1-templates-template-template) | `DELETE /v1/templates/template/{template}` |
| [Delete every template of an account](/docs/api/delete-v-1-templates-account-account) | `DELETE /v1/templates/account/{account}?force=true` |

An unknown template ID is answered with `404`.

### List Templates

`account` selects the templates of one account; without it, the public templates are listed. `query` searches the ID, name and description (since v2.86.0). The listing is paged with `page` and `pageSize` (20 by default, up to 1000), starts from the newest template, and does not include the content:

```bash
curl "https://emailengine.example.com/v1/templates?account=example" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN"
```

```json
{
  "account": "example",
  "total": 2,
  "page": 0,
  "pages": 1,
  "templates": [
    {
      "id": "AAABgUIbuG0AAAAFZXhhbXBsZQ",
      "name": "Order Confirmation",
      "description": "Confirm orders",
      "format": "html",
      "created": "2025-05-14T11:00:00.000Z"
    },
    {
      "id": "AAABgUIbuG0AAAAEZXhhbXBsZQ",
      "name": "Welcome Email",
      "description": "Welcome new users to the platform",
      "format": "html",
      "created": "2025-05-14T10:00:00.000Z",
      "updated": "2025-05-14T12:00:00.000Z"
    }
  ]
}
```

`updated` is present once a template has been changed.

### Get a Template

```bash
curl "https://emailengine.example.com/v1/templates/template/AAABgUIbuG0AAAAE" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN"
```

```json
{
  "account": null,
  "id": "AAABgUIbuG0AAAAE",
  "name": "Welcome Email",
  "description": "Welcome new users to the platform",
  "format": "html",
  "created": "2025-05-14T10:00:00.000Z",
  "updated": "2025-05-14T12:00:00.000Z",
  "content": {
    "subject": "Welcome to {{params.companyName}}!",
    "text": "Hello {{params.firstName}},\n\nWelcome to {{params.companyName}}!",
    "html": "<h1>Hello {{params.firstName}}</h1><p>Welcome!</p>",
    "previewText": "Your account is ready"
  }
}
```

### Update a Template

```bash
curl -XPUT "https://emailengine.example.com/v1/templates/template/AAABgUIbuG0AAAAE" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "content": {
      "subject": "Welcome to {{params.companyName}}, {{params.firstName}}!",
      "text": "Hello {{params.firstName}},\n\nWelcome to {{params.companyName}}!",
      "html": "<h1>Updated content</h1>",
      "previewText": "Your account is ready"
    }
  }'
```

```json
{
  "updated": true,
  "account": null,
  "id": "AAABgUIbuG0AAAAE"
}
```

`name`, `description` and `format` keep their values when you leave them out. Before v2.79.8 an update without `format` reset it to `html`. `content` is replaced as a whole: send every content field, because one that you leave out is removed from the template.

### Delete Templates

```bash
curl -XDELETE "https://emailengine.example.com/v1/templates/template/AAABgUIbuG0AAAAE" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN"
```

```json
{
  "deleted": true,
  "account": null,
  "id": "AAABgUIbuG0AAAAE"
}
```

To delete every template of one account, name the account and confirm with `force=true`:

```bash
curl -XDELETE "https://emailengine.example.com/v1/templates/account/example?force=true" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN"
```

```json
{
  "flushed": true,
  "account": "example"
}
```

## See Also

- [Mail merge](/docs/sending/mail-merge) - Sending one template to a list with per-recipient values
- [Basic sending](/docs/sending/basic-sending) - The submit fields a template fills in
- [Templates API](/docs/api/get-v-1-templates) - The endpoint reference
- [Suppression Lists](/docs/sending/deliverability/suppression-lists) - The unsubscribe link a template can place
