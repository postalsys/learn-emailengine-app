---
title: Terminal Console
sidebar_label: Terminal Console
description: The emailengine console command opens a control panel in the terminal for a lost admin sign-in, the encryption secret, moving to another server, and checking the database
sidebar_position: 9
---

# Terminal Console

`emailengine console` opens a control panel in the terminal (since v2.100.0). It covers what the admin interface cannot do: a lost sign-in, a new encryption secret, a move to another server, and problems in the database.

![The console: a list of actions on the left, the description of the selected one on the right, and the state of the server below it](/img/screenshots/console/home.png)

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

**No EmailEngine Data Found** (**no data** in the corner in v2.100.0) means that no EmailEngine has used this database so far. Unless the server is new, the address or the database number at its end is wrong, or the server uses an `EENGINE_REDIS_PREFIX` that the console was started without.

If the secret is missing or is not the one the server uses, the console asks for it when an action needs it, and keeps it until you close the console.

## Use the Console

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
| **Change the secret** | Encrypts all stored credentials with a new secret, or for the first time. See [Secret Encryption](/docs/deployment/encryption#change-the-secret-in-the-console) | Stop it first | [`encrypt`](/docs/configuration/cli#encrypt-command) |
| **Remove the secret** | Stores all credentials in cleartext, so that EmailEngine can run without a secret | Stop it first | `encrypt --decrypt` |
| **Export** | Writes accounts, settings and credentials to a file, or only the records you choose. See [Moving to Another Server](/docs/deployment/moving-servers) | Can keep running | [`export --file`](/docs/configuration/cli#export-file) |
| **Import an export** | Compares an export file with this server, and adds what you choose | Restart it afterwards | [`import`](/docs/configuration/cli#import) |
| **Start paused accounts** | Lists the [paused accounts](/docs/accounts/managing-accounts#pausing-accounts), and starts one or all of them | Can keep running | [`accounts start`](/docs/configuration/cli#accounts) |
| **Check and repair** | Runs the checks of [`doctor`](#check-and-repair) | Can keep running | [`doctor`](/docs/configuration/cli#doctor) |
| **Browse** | [Shows the records of the database](#browse-the-database) | Can keep running | None |

The **More** menu has three more: the access tokens, the license key, and an analysis of a bounce message. The admin interface and the [CLI](/docs/configuration/cli) offer the first two as well, and `emailengine check-bounce` is the third.

### Check and Repair

Runs every check of the database and lists the results, with problems first. The lower panel shows what was found for the selected check.

![The Check and Repair window: one account record missing from the account list and three keys left from deleted accounts, both with a repair, and the other checks in order](/img/screenshots/console/doctor.png)

Checking changes nothing. **F9** lists what the repair of the selected check would change, and makes the changes after a confirmation. **F2** saves the report to a file. The [CLI reference](/docs/configuration/cli#doctor) describes each check.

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
