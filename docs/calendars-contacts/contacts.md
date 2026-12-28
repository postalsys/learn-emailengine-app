---
title: Contacts
sidebar_position: 3
description: List address books and contacts, search, create and change contacts, import and export vCard, and manage contact photos on Microsoft 365, Google and CardDAV accounts
keywords:
  - contacts API
  - address book
  - CardDAV
  - vCard
  - People API
---

# Contacts

The contact endpoints read and change the address books of a connected account and the contacts in them, with one contact shape for Microsoft 365 (Microsoft Graph), Google (People API) and CardDAV. Which accounts have contacts, and the access they need, is covered in [Calendars, Contacts and Tasks](/docs/calendars-contacts).

## Endpoints

Every path starts with `/v1/account/{account}`. The links open the reference of each endpoint, with its full schema.

| Request | Description |
|---------|-------------|
| [`GET /addressbooks`](/docs/api/get-v-1-account-account-addressbooks) | List address books |
| [`POST /addressbooks`](/docs/api/post-v-1-account-account-addressbooks) | Create an address book |
| [`GET /addressbook/{addressBook}`](/docs/api/get-v-1-account-account-addressbook-addressbook) | Get an address book |
| [`PUT /addressbook/{addressBook}`](/docs/api/put-v-1-account-account-addressbook-addressbook) | Rename an address book |
| [`DELETE /addressbook/{addressBook}`](/docs/api/delete-v-1-account-account-addressbook-addressbook) | Delete an address book |
| [`GET /addressbook/{addressBook}/contacts`](/docs/api/get-v-1-account-account-addressbook-addressbook-contacts) | List contacts |
| [`GET /contacts/search`](/docs/api/get-v-1-account-account-contacts-search) | Search contacts in every address book |
| [`POST /addressbook/{addressBook}/contact`](/docs/api/post-v-1-account-account-addressbook-addressbook-contact) | Create a contact |
| [`POST /addressbook/{addressBook}/contacts/import`](/docs/api/post-v-1-account-account-addressbook-addressbook-contacts-import) | Import contacts from vCard |
| [`GET /addressbook/{addressBook}/contact/{contact}`](/docs/api/get-v-1-account-account-addressbook-addressbook-contact-contact) | Get a contact |
| [`PUT /addressbook/{addressBook}/contact/{contact}`](/docs/api/put-v-1-account-account-addressbook-addressbook-contact-contact) | Update a contact |
| [`DELETE /addressbook/{addressBook}/contact/{contact}`](/docs/api/delete-v-1-account-account-addressbook-addressbook-contact-contact) | Delete a contact |
| [`GET /addressbook/{addressBook}/contact/{contact}/vcf`](/docs/api/get-v-1-account-account-addressbook-addressbook-contact-contact-vcf) | Download a contact as vCard |
| [`GET /addressbook/{addressBook}/contact/{contact}/photo`](/docs/api/get-v-1-account-account-addressbook-addressbook-contact-contact-photo) | Download a contact photo |
| [`PUT /addressbook/{addressBook}/contact/{contact}/photo`](/docs/api/put-v-1-account-account-addressbook-addressbook-contact-contact-photo) | Set a contact photo |
| [`DELETE /addressbook/{addressBook}/contact/{contact}/photo`](/docs/api/delete-v-1-account-account-addressbook-addressbook-contact-contact-photo) | Remove a contact photo |

`primary` names the account's default address book wherever an `{addressBook}` is expected. IDs come from the provider; URL-encode them in a path.

## Address books

An address book is a different thing on each provider:

| Provider | `kind` | What it is | Default (`primary`) |
|----------|--------|------------|---------------------|
| Microsoft 365 | `folder` | A contact folder | The root Contacts folder |
| Google | `group` | A contact group: `myContacts`, which holds every contact, and the user's own groups | `myContacts` |
| CardDAV | `collection` | A CardDAV address book | The first address book the account can write to |

```bash
curl "https://emailengine.example.com/v1/account/example/addressbooks" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN"
```

```json
{
  "addressBooks": [
    { "id": "myContacts", "name": "My contacts", "kind": "group", "primary": true, "readOnly": false },
    { "id": "4a1c2e3d0b9f8a7c", "name": "Customers", "kind": "group", "primary": false, "readOnly": false }
  ]
}
```

`POST /v1/account/{account}/addressbooks` and `PUT /v1/account/{account}/addressbook/{addressBook}` take `{ "name": "..." }` and return the address book as stored. `DELETE` removes an address book and the contacts in it, with these exceptions on Google: deleting a group deletes the group only, and its contacts stay in `myContacts`; `myContacts` itself cannot be deleted (`400 UnsupportedOperation`).

Microsoft 365 contact lists (groups of contacts inside a folder) are not available, because Microsoft Graph has no API for them.

## The contact object

| Field | Type | Description |
|-------|------|-------------|
| `id` | string | Contact ID |
| `addressBook` | string or null | ID of the address book it was read from |
| `uid` | string or null | The contact's UID |
| `name` | object | `prefix`, `given`, `middle`, `family`, `suffix`, `full` |
| `nickname` | string or null | Nickname |
| `emails` | array | `{ type, address, pref }` |
| `phones` | array | `{ type, number, pref }` |
| `addresses` | array | `{ type, poBox, extended, street, locality, region, postalCode, country }` |
| `urls` | array | `{ type, url, pref }` |
| `organization` | object or null | `{ name, department, title }` |
| `birthday` | string or null | `YYYY-MM-DD`, or `--MM-DD` without a year |
| `notes` | string or null | Free text, up to 65536 characters |
| `groups` | array | Contact group IDs on Google (`myContacts`, which every contact is in, is not listed), category names on Microsoft 365 and CardDAV |
| `photo` | boolean | Whether the contact has a photo. Not reported on Microsoft 365; request the [photo](#photos) instead |
| `metadata` | object | Your own key-value pairs (at most 20 keys, values up to 1024 characters), stored with the provider, readable by other software with access to the mailbox |
| `created`, `updated` | string or null | Timestamps from the provider. Google has no `created` |
| `etag` | string or null | The provider's version of the contact |

`type` is a free-form label such as `work` or `home` (up to 64 characters). A request can carry up to 50 emails, 50 phones, 20 addresses, 20 URLs and 100 groups.

### What Microsoft 365 keeps

An Outlook contact has a fixed set of fields, so part of what a request carries is dropped without an error. The response shows what was stored.

| Field | Stored |
|-------|--------|
| `emails` | The first three, without `type` and `pref` |
| `phones` | Every `work` and `home` number, and one mobile number: the first of type `cell` or `mobile`, or else the first of any other type. It reads back as `cell` |
| `addresses` | One each of type `work`, `home` and `other`, without `poBox` and `extended`. An address without a type counts as `other`, and one of any other type is dropped |
| `urls` | The first one, read back as `work` |
| `birthday` | Only with a year |

## Listing contacts

```bash
curl "https://emailengine.example.com/v1/account/example/addressbook/primary/contacts?q=ann&pageSize=20" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN"
```

```json
{
  "total": 1,
  "page": 0,
  "pages": 1,
  "contacts": [
    {
      "id": "c4859290147283371",
      "addressBook": "myContacts",
      "name": { "given": "Ann", "family": "Example", "full": "Ann Example" },
      "emails": [{ "type": "work", "address": "ann@example.com" }],
      "phones": [{ "type": "mobile", "number": "+372 555 1234" }],
      "organization": { "name": "ACME", "title": "Engineer" },
      "groups": ["4a1c2e3d0b9f8a7c"],
      "photo": false
    }
  ]
}
```

| Query parameter | Default | Description |
|-----------------|---------|-------------|
| `q` | | Only contacts whose full, given or family name, nickname, organization name, email address or phone number contains this text (case-insensitive) |
| `metadataKey`, `metadataValue` | | Only contacts whose metadata holds this key, with this value when one is given |
| `page`, `pageSize` | `0`, `100` | Paging |

The address book is read from the provider whole, then filtered and paged in EmailEngine. Of a Google contact group other than `myContacts`, up to 1000 members are read.

## Searching contacts

`GET /v1/account/{account}/contacts/search?q=...` searches every address book of the account through the provider's own search and returns the matches without paging:

```bash
curl "https://emailengine.example.com/v1/account/example/contacts/search?q=ann" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN"
```

```json
{
  "contacts": [
    {
      "id": "c4859290147283371",
      "name": { "full": "Ann Example" },
      "emails": [{ "address": "ann@example.com" }]
    }
  ]
}
```

What matches depends on the provider:

| Provider | How `q` matches | Results |
|----------|-----------------|---------|
| Microsoft 365 | Display name, given name or surname starting with `q` | Every match |
| Google | The People API `searchContacts` method | At most 30 |
| CardDAV | Name, email address, phone number or organization containing `q`, case-insensitive, across every address book | At most 100 |

To match email addresses and phone numbers on every provider, list one address book with `q` instead.

## Creating and updating contacts

```bash
curl -X POST "https://emailengine.example.com/v1/account/example/addressbook/primary/contact" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "name": { "given": "Ann", "family": "Example" },
    "emails": [{ "type": "work", "address": "ann@example.com" }],
    "phones": [{ "type": "mobile", "number": "+372 555 1234" }],
    "organization": { "name": "ACME", "title": "Engineer" },
    "metadata": { "crmId": "A-1042" }
  }'
```

Every field of the [contact object](#the-contact-object) except the read-only ones (`id`, `addressBook`, `uid`, `photo`, `created`, `updated`, `etag`) can be given. The response is the contact as stored. On Google a new contact is always in `myContacts`, and also in the group named in the path and in any group listed in `groups`.

`PUT .../contact/{contact}` changes the fields given and returns the contact as stored. Fields left out stay as they are, and a list field (`emails`, `phones`, `addresses`, `urls`, `groups`) is replaced as a whole, so send the full list.

`DELETE .../contact/{contact}` deletes the contact and returns `{ "deleted": true }`.

## vCard import and export

`GET .../contact/{contact}/vcf` returns the contact as a vCard document (`text/vcard`, downloaded as `contact.vcf`). On CardDAV it is the stored card itself; on Microsoft 365 and Google EmailEngine builds it from the contact.

`POST .../addressbook/{addressBook}/contacts/import` creates a contact from every vCard in a document, base64-encoded in `content` (up to 2 MB), and returns the contacts as stored:

```bash
curl -X POST "https://emailengine.example.com/v1/account/example/addressbook/primary/contacts/import" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d "{\"content\": \"$(base64 < contacts.vcf | tr -d '\n')\"}"
```

```json
{
  "contacts": [
    { "id": "c4859290147283371", "name": { "full": "Ann Example" } }
  ]
}
```

On CardDAV each card is stored as it is, under its own UID (a UID is added to a card that has none). On Microsoft 365 and Google each card is converted to the contact fields and created as a new contact; the card's UID and photo are not carried over. Cards are created one after another. The request fails at the first card that cannot be created, and the cards created before it stay.

## Photos

| Request | Description |
|---------|-------------|
| `GET .../contact/{contact}/photo` | Returns the photo as an image. `404 PhotoNotFound` when the contact has none |
| `PUT .../contact/{contact}/photo` | Sets or replaces the photo: `contentType` (`image/jpeg` by default, `image/png` or `image/gif`) and `content` (base64, up to 4 MB). Returns `{ "updated": true }` |
| `DELETE .../contact/{contact}/photo` | Removes the photo |

```bash
curl -X PUT "https://emailengine.example.com/v1/account/example/addressbook/primary/contact/c4859290147283371/photo" \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d "{\"contentType\": \"image/jpeg\", \"content\": \"$(base64 < ann.jpg | tr -d '\n')\"}"
```

Microsoft 365 does not allow removing a contact photo, only replacing it, so `DELETE` fails there with `400 UnsupportedOperation`. On CardDAV the photo is stored inside the card.

## In the admin interface

The account page links to a read-only **Contacts** page (`/admin/accounts/{account}/contacts`) that lists the contacts of one address book, the default one first, 50 to a page, with a filter on name, email and organization:

![Contacts page of an account](/img/screenshots/pim-contacts.png)

A contact opens on its own page with its email addresses, phone numbers, organization, addresses, birthday and notes. **Technical details** shows its ID and the vCard the provider returns. Nothing can be changed from these pages; use the API.

## See Also

- [Calendars, Contacts and Tasks](/docs/calendars-contacts) - backends, access, scopes and sync switches
- [Calendar, Contact and Task Webhooks](/docs/calendars-contacts/webhooks) - `contactNew`, `contactUpdated`, `contactDeleted` and the address book events
- [CalDAV and CardDAV Accounts](/docs/calendars-contacts/caldav-carddav) - CardDAV servers and logins for IMAP accounts
- [API Reference](/docs/api/emailengine-api) - the Contacts tag lists every endpoint with its schema
