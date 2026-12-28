---
title: Translations
sidebar_position: 7
description: The languages of EmailEngine's hosted pages and API validation errors, how the language is chosen, and how to contribute a translation
---

# Translations

The pages end users see - the hosted authentication form, the unsubscribe page, and the error and redirect pages around them - and the validation errors of the API are available in several languages. The admin interface is in English only.

## Supported Languages

| Language | Locale Code |
| -------- | ----------- |
| English  | `en`        |
| Estonian | `et`        |
| French   | `fr`        |
| German   | `de`        |
| Polish   | `pl`        |
| Japanese | `ja`        |
| Dutch    | `nl`        |
| Swedish  | `sv`        |
| Spanish  | `es`        |
| Italian  | `it`        |
| Turkish  | `tr`        |
| Finnish  | `fi`        |
| Latvian  | `lv`        |
| Lithuanian | `lt`      |
| Russian  | `ru`        |
| Ukrainian | `uk`       |

Swedish, Spanish, Italian and Turkish were added in EmailEngine v2.81.0, Finnish, Latvian and Lithuanian in v2.95.0, and Russian and Ukrainian in v2.98.0. The same languages are available for API validation messages.

## Language Selection

The first of these that names a supported language wins:

| Order | Source | Example | Remembered |
| ----- | ------ | ------- | ---------- |
| 1 | `locale` query parameter | `?locale=fr` | Yes, in a session cookie |
| 2 | `X-EE-Locale` request header | `X-EE-Locale: fr` | Yes, in a session cookie |
| 3 | The session cookie set by an earlier choice | | |
| 4 | `Accept-Language` header, which the browser sends | `Accept-Language: de-DE,de;q=0.9,en;q=0.8` | No |
| 5 | The `locale` setting, the default language of the instance | | |

The cookie is set only for pages. An API request (a path starting with `/v1/`) has to name its language every time.

### Hosted Form in a Chosen Language

Generate the form URL with [`POST /v1/authentication/form`](/docs/api/post-v-1-authentication-form) as usual, then append `&locale=<code>` to the returned `url` before redirecting the user:

```text
https://emailengine.example.com/accounts/new?data=eyJhY2NvdW50Ijoi...&sig=Ah0z...&locale=fr
```

The rest of the setup, from the first step to the result page, stays in that language.

### Default Language

Set it under **Configuration** > **General**, as **Default language** in the **Language** card, or with the `locale` setting:

```bash
curl -X POST https://emailengine.example.com/v1/settings \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"locale": "fr"}'
```

## What Is Translated

### Pages

- **Hosted authentication form:** every step, the labels, hints and buttons, the connection test results, and the page for an expired or invalid link
- **Unsubscribe page:** the confirmation, the option to subscribe again, and the status messages
- **Error pages:** OAuth2 failures, missing scopes, and connection errors
- **Redirect pages**

### API Validation Errors

The messages of a `400` validation error are translated too. Name the language with the query parameter or one of the two headers:

```bash
curl -X POST https://emailengine.example.com/v1/account \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "X-EE-Locale: de" \
  -H "Content-Type: application/json" \
  -d '{}'
```

```json
{
  "statusCode": 400,
  "error": "Bad Request",
  "message": "Ungültige Eingabe",
  "fields": [
    {
      "message": "\"account\" ist erforderlich",
      "key": "account",
      "path": "account"
    },
    {
      "message": "\"name\" ist erforderlich",
      "key": "name",
      "path": "name"
    }
  ]
}
```

## Contributing a Translation {#contributing-a-translation}

The catalogs live in the [`translations/`](https://github.com/postalsys/emailengine/tree/master/translations) directory of the EmailEngine repository. `messages.pot` is the template listing every translatable string, each `<locale>.po` holds one language, and the `<locale>.mo` beside it is the compiled form EmailEngine loads at runtime. A locale is served only if it is also listed in `locales.json`.

To add a language:

1. Create a new catalog in [Poedit](https://poedit.net/) from `messages.pot` (**Update from POT**)
2. Translate the strings and save the file as `<locale>.po`; Poedit compiles the `.mo` alongside it
3. Open a pull request against the repository, or send the `.po` file to andris@postalsys.com

The `README.md` in the same directory describes the equivalent GNU gettext command-line workflow, including how to refresh an existing catalog after strings change.

Validation error messages come from a separate package. Their translations are maintained in the [joi-messages](https://github.com/postalsys/joi-messages/tree/master/translations) repository.

## See Also

- [Hosted Authentication](/docs/accounts/hosted-authentication) - The public forms that translations apply to
- [Suppression Lists](/docs/sending/deliverability/suppression-lists) - The hosted unsubscribe page, another localized public page
- [API Reference Overview](/docs/api-reference#error-handling) - The shape of the validation errors that are translated
- [Settings Reference](/docs/configuration/settings) - The `locale` setting among all the others
