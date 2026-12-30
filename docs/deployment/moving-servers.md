---
title: Moving to Another Server
description: Move an EmailEngine instance, or some of its accounts, to another server with an encrypted export file, or move the whole Redis database
sidebar_position: 15
---

# Moving to Another Server

There are two ways to move EmailEngine:

| | Export file | Redis database |
|---|---|---|
| Moves | Accounts, settings and the other configuration, all or [only some of it](#move-only-some-records) | Everything, message indexes and queues included |
| Encryption secret | The new server can use another one | Has to be the same |
| A target that is in use already | Its records stay | Is replaced |
| Afterwards | The accounts sync again | EmailEngine continues where it stopped |
| Needs | v2.100.0 or newer on both servers | A copy of the Redis data |

Use an export file to move to a new installation, to split an instance, or to merge two. To move an instance as it is, stop EmailEngine, copy the [Redis backup](/docs/configuration/redis#backups) to the new server, and start EmailEngine there with the same `EENGINE_SECRET`. The rest of this page is about the export file.

## What an Export Contains

| Exported | Not exported |
|----------|--------------|
| Accounts, with their passwords and OAuth2 tokens | Messages, which stay on the mail server, and the message index |
| OAuth2 applications, SMTP gateways, webhook routes, templates and access tokens | Messages waiting in the [outbox](/docs/sending/outbox-queue), and undelivered webhooks |
| Settings | Suppression lists, account logs, finished message exports and TLS certificates |
| The admin password and the license key, [if you ask for them](/docs/configuration/cli#export-file) | Environment variables and configuration files |

The file holds every credential in full, so it is encrypted with a passphrase.

## Move the Instance

These steps use the command line. The [console](/docs/configuration/console) has the same under **Move to another server**.

### 1. Prepare the New Server

[Install EmailEngine](/docs/installation) and set `EENGINE_SECRET`, the same as on the old server or a new one. Register the license, unless it is a Developer plan or Starter key. These work on [one server at a time](/docs/licensing#one-server-per-key), so move such a key after you have stopped the old server.

Install the same version as on the old server, or a newer one.

### 2. Export on the Old Server

```bash
emailengine export --file backup.eedata
```

The command asks for a passphrase, then prints what it exported:

```text
Settings        22
OAuth2 apps      1
SMTP gateways    0
Accounts         4
Templates        1
Webhook routes   1
Access tokens    1
Exported to /home/user/backup.eedata, encrypted with the passphrase
```

It needs the Redis URL and the encryption secret of the old server. Give them with `--dbs.redis` and `--service.secret` where the environment does not have them. With Docker, write the file to `/tmp` in the container and [copy it out](/docs/configuration/console#files-in-a-container).

### 3. Stop the Old Server

Let the [outbox](/docs/sending/outbox-queue) run empty, then stop EmailEngine and keep it from starting again. If both servers use the same accounts, every webhook is delivered twice, and a provider that replaces the refresh token on each use signs one of the two out.

Do this soon after the export. Mail that arrives in between is announced by both servers. If much time has passed, export again once the server is stopped: the command does not need a running server, and the file then has the latest OAuth2 tokens.

### 4. Check the Import on the New Server

Copy the file to the new server. Without `--yes`, the command only compares it with what is there:

```bash
emailengine import --file backup.eedata
```

```text
Export of EmailEngine 2.100.0, made at 2026-12-29T15:50:33.304Z

                In the file  New  Same  Different  Not usable
Settings                 22   21     0          1           0
OAuth2 apps               1    1     0          0           0
SMTP gateways             0    0     0          0           0
Accounts                  4    4     0          0           0
Templates                 1    1     0          0           0
Webhook routes            1    1     0          0           0
Access tokens             1    1     0          0           0

Already here, with other values (this server -> the file). Kept as they are unless replaced:
  settings:serviceUrl
      value: https://new.example.com -> https://emailengine.example.com

Check these, they give access to this server or run on it:
  Access tokens for the whole instance: Production API token

Nothing was changed. Run the command again with --yes to import the new records.
Add --replace all to take over every record that differs (the service URL excepted), or --replace KIND:ID for single ones.
```

The records under **Check these** can use the server or run code on it, such as access tokens for the whole instance and webhook routes with scripts. Make sure you know them, above all in a file from somebody else.

In the console, **Import from a file** (**Import an export** before v2.101.0) shows the same comparison, and **Space** chooses for each difference whether to keep or replace it:

![The import window: the number of new, equal and different records of each kind, the records that differ, and a comparison of the selected one](/img/screenshots/console/import.png)

### 5. Import

```bash
emailengine import --file backup.eedata --yes
```

This adds the new records. Records that exist with other values stay as they are, unless you name them with `--replace settings:timezone` or replace all of them with `--replace all`. `all` leaves out the [Service URL](/docs/configuration/settings#service-url), because the new server usually has its own.

If EmailEngine was running during the import, restart it.

### 6. Start the Accounts

Imported accounts are [paused](/docs/accounts/managing-accounts#pausing-accounts), so that they do not connect while the old server still uses them. When the old server is stopped and the license is registered on the new one, start them:

```bash
emailengine accounts start --all
```

In the console, open **Pause and start** (**Start paused accounts** before v2.101.0), choose all with **Ctrl+A**, and press **F9**:

![The Pause and Start Accounts window with the paused accounts, and a question whether the old server is stopped](/img/screenshots/console/paused.png)

### 7. Finish

1. Point the hostname, or the proxy, to the new server. If its address is a new one, change the [Service URL](/docs/configuration/settings#service-url) and add the new redirect URL to your OAuth2 applications at Google, Microsoft and other providers
2. Check that the accounts are `connected`
3. Delete the export file

## After the Move

- Each account syncs its mailbox from the beginning, and sends [`accountInitialized`](/docs/webhooks/accountinitialized)
- EmailEngine sends [`messageNew`](/docs/webhooks/messagenew) for messages received since the export was made, not for older ones
- The `id` of a message in an IMAP account can be different on the new server. See [IDs Explained](/docs/receiving/ids-explained) for the identifiers that stay the same

## Move Only Some Records

Name the accounts to export them together with what belongs to them, which is their OAuth2 applications, templates, webhook routes and access tokens:

```bash
emailengine export --account user123 --account user456 --file part.eedata
```

Or name each record as `KIND:ID`. Then only these are exported:

```bash
emailengine export --only accounts:user123 --only oauth2:AAABkw --file part.eedata
```

The command warns about what the records need that is not in the file, for example the OAuth2 application an account signs in with. The other server must have it under the same ID, which it does if it came there in an earlier export. An application that was created there by hand has another ID, and the import refuses the accounts that need it.

In the console, choose **Export**, then **Choose**. **Space** selects a record, and **F7** adds what the selected ones need:

![The export window: one of five accounts is selected, and a note says that it signs in with an OAuth2 application that is not in the file](/img/screenshots/console/export-choose.png)

Accounts that stay on the old server keep running there. Pause or delete the ones you moved before you start them on the new server:

```bash
emailengine accounts pause --account user123 --account user456
```

## Records That Cannot Be Imported

The comparison counts them under **Not usable**, with the reason:

| Reason | What to do |
|--------|------------|
| It uses an OAuth2 app which is neither in the file nor on this server | Export the application as well, with `--only oauth2:ID` |
| It belongs to an account which is neither in the file nor on this server | Import the account first, or in the same file |
| The same OAuth2 login belongs to another account | The new server has this mailbox under another account ID. Delete one of the two |

The import is refused as a whole in these cases:

| Message | Cause |
|---------|-------|
| `EmailEngine encrypts its credentials on this database. Give its secret with EENGINE_SECRET.` | The command was started without the secret of the new server |
| `EENGINE_SECRET is not the secret that EmailEngine uses on this database.` | The secret is another one than the server was started with |
| `The credentials in the file were encrypted where they come from, and this server has no secret set` | The new server would store them in cleartext. Set a secret, or allow it with `--allow-unencrypted` |
| `The passphrase is wrong, or the file is damaged` | Try the passphrase again, or make a new export |
| `The file was made by a newer EmailEngine` | Update the new server |

## See Also

- [CLI Reference](/docs/configuration/cli#export-file) - Every option of `export`, `import` and `accounts`
- [Terminal Console](/docs/configuration/console) - The same steps in a control panel
- [Redis Backups](/docs/configuration/redis#backups) - Copies of the whole database
- [Secret Encryption](/docs/deployment/encryption) - What `EENGINE_SECRET` protects
- [Licensing](/docs/licensing#one-server-per-key) - Moving a license key to another server
