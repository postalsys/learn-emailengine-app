---
title: Terminal Console
sidebar_label: Terminal Console
description: The emailengine console command opens a control panel in the terminal for setting up a new server, a lost admin sign-in, the encryption secret, moving to another server, and checking the database
sidebar_position: 9
---

# Terminal Console

`emailengine console` opens a control panel in the terminal (since v2.100.0). It covers what the admin interface cannot do: the setup of a new server, a lost sign-in, a new encryption secret, a move to another server, and problems in the database.

![The console: a list of actions on the left, and an overview on the right with what needs attention and the state of the server](/img/screenshots/console/home.png)

The console works on the Redis database directly. It does not ask for a login, and EmailEngine does not have to be running.

:::warning[Whoever can start it has full access]
The console needs only the Redis URL, and the encryption secret for the actions that read credentials. Protect both like the admin password.
:::

## Open the Console

The console needs an interactive terminal. On Windows it runs since v2.100.1, in Windows Terminal and in the classic console window; v2.100.0 exits with an error there.

| Installation | Command |
|--------------|---------|
| Binary or npm | `emailengine console` |
| [Automated installer](/docs/installation/linux#method-1-automated-installer-ubuntudebian) | `sudo sh -c 'set -a; . /etc/emailengine.env; exec /opt/emailengine console'` |
| Docker Compose | `docker compose exec emailengine node bin/emailengine.js console` |
| Docker | `docker exec -it <container> node bin/emailengine.js console` |
| Kubernetes | `kubectl exec -it -n emailengine deployment/emailengine -- node bin/emailengine.js console` |
| Windows | `.\emailengine.exe console` in the [directory of the executable](/docs/installation/windows#step-2-download-emailengine) |
| Source | `node bin/emailengine.js console` in the application directory |

It needs the Redis URL and the encryption secret of the server. In a container, both are set already. With the installer, they are in `/etc/emailengine.env`, which the command in the table loads. On Windows, the console reads them from the `.env` file in the directory it is started in. Otherwise, give them as options:

```bash
emailengine console --dbs.redis="redis://127.0.0.1:6379/8" --service.secret="your-secret"
```

The top right corner shows the address of the Redis database, in purple if it is on another machine, and whether EmailEngine is running on it. To work on another database, start the console with its address:

```bash
emailengine console --dbs.redis="redis://10.0.0.5:6379/8"
```

The variables `EENGINE_REDIS`, `REDIS_URL` and `EENGINE_SECRET` take precedence over these options. Unset them first where they are set. Since v2.100.1, the console says so next to the commands it suggests.

**no data** in the corner means that no EmailEngine has used this database so far. For a new server, continue with [Set Up a New Server](#set-up-a-new-server). Otherwise the address or the database number at its end is wrong, or the server uses an `EENGINE_REDIS_PREFIX` that the console was started without.

If the secret is missing or is not the one the server uses, the console asks for it when an action needs it, and keeps it until you close the console.

## Set Up a New Server

*Since v2.101.0*

On a database that no EmailEngine has used yet, the console opens on **Set up this server**. `emailengine setup` starts it directly. Run it before the first start: a new instance without an admin password lets everybody who can reach it into the admin interface.

![Step 2 of the setup: the address of the server, the language and the time zone, with the list of the six steps on the left](/img/screenshots/console/setup.png)

| Step | Sets |
|------|------|
| Admin password | The password of the user `admin`, typed or generated |
| Address and language | The [Service URL](/docs/configuration/settings#service-url), the language and the time zone |
| License | A license key, or a 14-day trial. The trial is requested from `postalsys.com` at the last step |
| Webhooks | The address that receives the [webhooks](/docs/webhooks/overview), for all events or for new messages only |
| API access | An [access token](/docs/api-reference/access-tokens) with the `api` scope |
| Review and write | Writes everything. Nothing is stored before this step |

Every step can be left out. What the configuration of the server sets itself, with `EENGINE_SETTINGS`, `EENGINE_PREPARED_PASSWORD` or `EENGINE_PREPARED_LICENSE`, is shown and cannot be changed. Until the first start, **Change the setup** opens the steps again.

The [encryption secret](/docs/deployment/encryption) is not part of the setup, since it must not be stored in Redis. The console points out when none is set.

With Docker Compose, run the setup before `docker compose up`:

```bash
docker compose run --rm emailengine node bin/emailengine.js setup
```

For scripts, the [`setup` command](/docs/configuration/cli#setup) takes the same values as options.

## Use the Console

The console opens on an overview: what needs attention, and the state of the server. **Enter** goes to the action that helps with the first problem. Before v2.101.0 it opens on the list of actions.

The mouse works as well, if the terminal supports it.

| Key | Does |
|-----|------|
| Up, Down | Move through the list. The right side explains the selected action, says whether EmailEngine may keep running meanwhile, and names the command that does the same |
| Enter | Start the action |
| Tab | Next field or button in a dialog |
| Esc | Close the window or dialog |
| F5, F6 | Enlarge the panel, go to the next panel |
| F10 | Open the menu |
| F1 | Show the help |
| Alt+X | Exit |

The bottom line shows the keys of the open window. **View** > **Colour theme** changes the colors.

An action that cannot be undone asks you to type a word first:

![A confirmation: 3 records will be added and 0 replaced, type IMPORT to continue, with the Import button disabled until the word is typed](/img/screenshots/console/confirm.png)

## Actions

| Action | Does | EmailEngine | As a command |
|--------|------|-------------|--------------|
| **Reset admin password** | Sets a new password, or a random one. Also turns off two-factor authentication, removes the passkeys and ends every session. See [Reset the Admin Password](/docs/configuration/reset-password) | Can keep running | [`password`](/docs/configuration/cli#password-management) |
| **Turn off two-factor** | Lets the admin sign in with the password alone. The password and the passkeys stay | Can keep running | `password --disable-2fa` |
| **End all sessions** | Signs everybody out of the admin interface, single sign-on sessions included. Access tokens keep working | Can keep running | `password --end-sessions` |
| **Review access** | [Shows what lets somebody in or sends data out](#review-access) | Can keep running | None |
| **Pause and start** | Lists the accounts, [pauses](/docs/accounts/managing-accounts#pausing-accounts) the ones you choose and starts them again | Can keep running | [`accounts`](/docs/configuration/cli#accounts) |
| **Export to a file** | Writes accounts, settings and credentials to a file, or only the records you choose. See [Moving to Another Server](/docs/deployment/moving-servers) | Can keep running | [`export --file`](/docs/configuration/cli#export-file) |
| **Import from a file** | Compares an export file with this server, and adds what you choose | Restart it afterwards | [`import`](/docs/configuration/cli#import) |
| **License key** | Shows, adds and removes the license key | Restart it afterwards | [`license import`](/docs/configuration/cli#import-license) |
| **Change encryption secret** | Encrypts all stored credentials with a new secret, or for the first time. See [Secret Encryption](/docs/deployment/encryption#change-the-secret-in-the-console) | Stop it first | [`encrypt`](/docs/configuration/cli#encrypt-command) |
| **Remove encryption** | Stores all credentials in cleartext, so that EmailEngine can run without a secret | Stop it first | `encrypt --decrypt` |
| **Check and repair** | Runs the checks of [`doctor`](#check-and-repair) | Can keep running | [`doctor`](/docs/configuration/cli#doctor) |
| **Memory use** | [Shows what fills Redis](#memory-use), and clears what EmailEngine does not need | Can keep running | [`memory`](/docs/configuration/cli#memory) |
| **Browse records** | [Shows the records of the database](#browse-the-database) | Can keep running | None |

**Review access**, **Memory use**, and pausing accounts are available since v2.101.0. Earlier versions have the access tokens, the license key and an analysis of a bounce message in the **More** menu.

:::tip[Stop EmailEngine in a container]
`docker exec` runs the console inside the container that would have to stop. To change the encryption secret, stop EmailEngine and run the console in a container of its own:

```bash
docker compose stop emailengine
docker compose run --rm emailengine node bin/emailengine.js console
```
:::

### Review Access

Lists, with the newest first:

- **Admin sign-in** - the password, two-factor authentication and each passkey
- **Access tokens** - what each one may do, when it was created and used last, and from which IP address
- **SMTP and IMAP** - the SMTP server and the IMAP proxy, and whether a shared password signs in to every account
- **Webhook targets** - the addresses that receive events: the global one, those of accounts, and the webhook routes. Also the authentication server and the AI provider, if they are set
- **OAuth2 apps**, **Scripts** and **MCP clients**

![The Review Access window: kinds of access on the left, the access tokens on the right with creation and last use, and details of the selected one](/img/screenshots/console/access.png)

An orange name marks what deserves a look, such as a token with full access made in the last seven days, or one that was never used. **F8** revokes the selected access token or passkey, and **F4** creates an access token. The other kinds are changed in the admin interface, on the page the details name. Revoking a passkey does not end sessions opened with it; use **End all sessions** for that.

### Check and Repair

Runs every check of the database and lists the problems. The checks that passed are one line at the end. The lower panel shows what was found, and what the repair does.

![The Check and Repair window: one account record missing from the account list and three keys left from deleted accounts, both with a repair, and one line for the checks that passed](/img/screenshots/console/doctor.png)

Checking changes nothing. **F9** lists what the repair of the selected check would change, and makes the changes after a confirmation. The [CLI reference](/docs/configuration/cli#doctor) describes each check.

**F2** saves a report for support: versions, the memory use of Redis, counts, and the results of the checks. It holds no addresses, names, account IDs or credentials. Before v2.101.0, F2 saves the full results, which name accounts.

### Memory Use

Shows how the memory is divided between the kinds of records, or between the 20 largest accounts (**F4**). The sizes are estimates from samples, so a large database is not slowed down.

![The Memory Use window: a table with the number of keys, the estimated size and the share of each kind, and an explanation of the selected one](/img/screenshots/console/memory.png)

**F9** clears the selected kind after a confirmation, where that is possible:

| Kind | After clearing it |
|------|-------------------|
| Account logs | The logs start again. Nothing else changes |
| Finished queue entries | Only the record that they were done is lost |
| Failed webhooks, messages, exports | They can no longer be retried |
| Left from deleted accounts | Nothing EmailEngine uses is lost |


### Browse the Database

Shows the records of the database by group, with their values decoded. Nothing can be changed here.

![The browse window: groups of records on the left, and the fields of an OAuth2 application on the right with its client secret hidden](/img/screenshots/console/browse.png)

**F3** finds a key by a part of its name, for example an account ID. Passwords, tokens and secrets are hidden. **F4** shows them after a confirmation, until you press it again or close the window.

## Files in a Container

In a container, the file dialogs of the export and the import show the file system of the container. A file that is written there is lost with the container, so copy it out, and copy an import file in first:

```bash
docker cp <container>:/tmp/backup.eedata .
docker cp backup.eedata <container>:/tmp/
```

EmailEngine does not run as root in the [official image](/docs/installation/docker), so choose a directory it can write to, such as `/tmp`.

## See Also

- [Command Line Interface](/docs/configuration/cli) - The same actions as commands, for scripts
- [Moving to Another Server](/docs/deployment/moving-servers) - Export, import, and starting the accounts, step by step
- [Reset the Admin Password](/docs/configuration/reset-password) - A lost password or second factor
- [Secret Encryption](/docs/deployment/encryption) - What the secret encrypts, and how to change it
- [Troubleshooting](/docs/troubleshooting) - Problems with accounts, webhooks and startup
