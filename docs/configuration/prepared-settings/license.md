---
title: Prepared License
sidebar_position: 2
description: Register an EmailEngine license key at startup through an environment variable, a file or the command line
---

# Prepared License

Set `EENGINE_PREPARED_LICENSE` to a license key, and EmailEngine registers it at every start. It replaces the manual step of uploading the key on the **License** page.

```bash
export EENGINE_PREPARED_LICENSE_FILE=/etc/emailengine/license.txt
emailengine
```

At startup EmailEngine verifies the key and stores it in Redis, logging `License imported`. A key that does not verify, or one that has already expired, is fatal: the log shows `License import failed` and the process exits with status 13, so a wrong value stops the deployment rather than running it unlicensed. The `_FILE` form shown above reads the key from a file, which is the simplest way to pass the multi-line format.

## License Key Formats

`EENGINE_PREPARED_LICENSE` accepts two formats.

### License File (PEM Format)

The contents of the `license-KEYID.txt` file downloaded from [postalsys.com/licenses](https://postalsys.com/licenses). Use this format unless something in the way cannot carry line breaks:

```bash
export EENGINE_PREPARED_LICENSE="-----BEGIN LICENSE-----
Application: EmailEngine
Licensed to: Example Company

h6FspGM0NTSha6gwY2FlMjY2Y6Fus0V4YW1wbGUgQ29tcGFueSBJbmOhaKNBQ1OhYbFAZXhhbX
BsZS9kZW1vLWFwcKFjzwAAAZnw+ZsOoXPEK0VYQU1QTEVfU0lHTkFUVVJFX05PVF9WQUxJRF9G
T1JfUFVCTElDX0RFTU8=
-----END LICENSE-----"

emailengine
```

See [Generate License Keys](/docs/licensing#generate-license-keys) for how to get one.

### Exported License Key

A single-line form produced by the EmailEngine CLI. It is the base64url encoding of the license body, with the header lines and the `BEGIN`/`END` markers stripped, so it survives environments that cannot carry newlines:

```bash
emailengine license export --dbs.redis="redis://127.0.0.1:6379/8"
```

The command prints the encoded key on stdout without a trailing newline. Use it on another instance:

```bash
export EENGINE_PREPARED_LICENSE="i0-AgqFsxFWFoWvEDGC7abcdefghijklmnopqrstuvwxyz"
emailengine
```

EmailEngine tells the two formats apart by looking for `BEGIN LICENSE`: anything without that marker is treated as the encoded form.

The export is also a way to move a license between instances without visiting the license portal. A Developer plan or Starter key works on one server at a time: release it from the old server on the [License keys](https://postalsys.com/licenses) page first, or the license server answers `LicenseBoundElsewhere` and the new instance pauses. See [One server per key](/docs/licensing#one-server-per-key).

## Configuration Methods

import Tabs from '@theme/Tabs';
import TabItem from '@theme/TabItem';

<Tabs groupId="config-method">
<TabItem value="env" label="Environment Variable">

```bash
# From a file, in either format
export EENGINE_PREPARED_LICENSE_FILE=/etc/emailengine/license.txt

# Or as the value itself, in the exported format
export EENGINE_PREPARED_LICENSE="i0-AgqFsxFWFoWvEDGC7abcdefghijklmnopqrstuvwxyz"

emailengine
```

</TabItem>
<TabItem value="cli" label="Command-Line">

```bash
emailengine --preparedLicense="i0-AgqFsxFWFoWvEDGC7abcdefghijklmnopqrstuvwxyz"
```

The same key can be set in a TOML configuration file as `preparedLicense = "..."`. `--licensePath=/etc/emailengine/license.txt` loads a license file instead.

</TabItem>
<TabItem value="docker" label="Docker">

Mount the license file and point `EENGINE_PREPARED_LICENSE_FILE` at it:

```bash
docker run -d \
  -p 127.0.0.1:3000:3000 \
  -v /srv/emailengine/license.txt:/run/secrets/license:ro \
  -e EENGINE_PREPARED_LICENSE_FILE=/run/secrets/license \
  -e EENGINE_REDIS=redis://redis:6379/8 \
  postalsys/emailengine:v2
```

</TabItem>
<TabItem value="docker-compose" label="Docker Compose">

**PEM format (multiline YAML):**
```yaml
services:
  emailengine:
    image: postalsys/emailengine:v2
    environment:
      EENGINE_PREPARED_LICENSE: |
        -----BEGIN LICENSE-----
        Application: EmailEngine
        Licensed to: Your Company Name

        eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9abcdefghijklmnopqrstuvwxyz...
        -----END LICENSE-----
```

**Exported format (single-line):**
```yaml
services:
  emailengine:
    image: postalsys/emailengine:v2
    environment:
      - EENGINE_PREPARED_LICENSE=${LICENSE_KEY}
```

```bash
# .env
LICENSE_KEY=i0-AgqFsxFWFoWvEDGC7abcdefghijklmnopqrstuvwxyz
```

</TabItem>
</Tabs>

## Verification

Check license status via API:

```bash
curl https://emailengine.example.com/v1/license \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN"
```

**Response:**
```json
{
  "active": true,
  "details": {
    "application": "@postalsys/emailengine-app",
    "key": "1edf01e35e75ed3425808eba",
    "licensedTo": "Example Company",
    "hostname": "emailengine.example.com",
    "created": "2026-01-13T07:47:42.695Z",
    "trial": false,
    "lt": false
  },
  "type": "EmailEngine License"
}
```

Without a license, `active` is `false` and `details` is `false`. Three more fields appear only when they apply: `suspended`, which is `true` while EmailEngine is stopped for want of a license, `accountLimit` (`limit` and `held`) for a license that caps the number of accounts, and `subscription` while the subscription behind a subscription license is not in good standing. See [`GET /v1/license`](/docs/api/get-v-1-license) for every field. The startup log also reports the outcome: `License imported` on success, and `No active license. Running in limited mode.` when nothing valid is stored.

## License Management

**Update license:**
1. Change `EENGINE_PREPARED_LICENSE` environment variable
2. Restart EmailEngine

The prepared key is imported on every startup, so the new license replaces the stored one at the next restart.

**Remove license via API:**
```bash
curl -X DELETE https://emailengine.example.com/v1/license \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN"
```

While `EENGINE_PREPARED_LICENSE` stays set, the key returns at the next restart. Remove the variable as well to keep the instance unlicensed.

## See Also

- [Prepared Settings](/docs/configuration/prepared-settings) - Pre-configure runtime settings
- [Prepared Access Tokens](/docs/configuration/prepared-settings/tokens) - Pre-configure API access tokens
- [CLI reference](/docs/configuration/cli#license-management) - `emailengine license export` and `import`
- [License API](/docs/api/get-v-1-license) - Reading, registering and removing the key over the API
- [Licensing](/docs/licensing) - License terms and how the key is validated
