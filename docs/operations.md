# Operations

How to look after a Drop server that runs with the `docker-compose.yml` in this repo. Run every command here from the repo's folder.

## What is stored

Files are never stored. One SQLite database, in the `data` volume, holds everything else:

| What              | Details                                                                                                         |
| ----------------- | --------------------------------------------------------------------------------------------------------------- |
| Transfer settings | The limits from the settings page, and whether transfers are paused                                             |
| Invites           | The name you gave, the limits, how many sends are used and a hash of the secret. Removed 30 days after they end |
| Daily totals      | How much data moved, how transfers ended and how many were refused. Nothing about a single transfer             |
| A signing key     | Made on the first start. It keeps people signed in                                                              |

Settings that need a restart are in `.env`, with the password. `.env.example` explains each one.

## Backups

Drop works again without a backup, but everyone has to sign in again, and invites, limits and totals are gone. This makes a safe copy while the server runs:

```bash
docker compose exec drop node -e 'const { DatabaseSync, backup } = require("node:sqlite"); backup(new DatabaseSync("/data/drop.sqlite"), "/data/backup.sqlite")'
docker compose cp drop:/data/backup.sqlite ./drop-backup.sqlite
```

The copy holds the signing key, so keep it as private as the password. Keep a copy of `.env` too.

To put a backup back:

```bash
docker compose stop
docker compose run --rm --no-deps --volume ./drop-backup.sqlite:/backup.sqlite:ro drop node -e 'const fs = require("node:fs"); for (const end of ["", "-wal", "-shm"]) fs.rmSync("/data/drop.sqlite" + end, { force: true }); fs.copyFileSync("/backup.sqlite", "/data/drop.sqlite")'
docker compose up --detach
```

## Upgrades

The [changelog](../CHANGELOG.md) says what changed. To get the latest version:

```bash
git pull
docker compose pull
docker compose up --detach
```

Running transfers get 25 seconds to finish. Sign-ins and invites carry on.

To stay on one version, set `DROP_VERSION` in `.env`, such as `DROP_VERSION=1.0.0`. The server and the command line tool can have different versions. If they're too far apart, the tool says which to update.

To undo an upgrade, set `DROP_VERSION` to the version before it. A new version only adds to the database, so the one before it still works.

## Limits

The owner changes these on the settings page, and they count from the next code or transfer:

| Limit                               | Default    |
| ----------------------------------- | ---------- |
| Code to send files expires after    | 10 minutes |
| Code to receive files expires after | 60 minutes |
| Size limit per transfer             | 20 GB      |
| Speed limit per transfer            | 40 MB/s    |
| Daily limit per IP address          | 50 GB      |
| Daily limit for everyone            | 200 GB     |

A day ends at midnight UTC. Data counts once, though the server receives it and sends it on, so your host can count twice as much.

These protect the server itself. They are in `.env` and need a restart:

| Limit                                       | Setting                                            | Default         |
| ------------------------------------------- | -------------------------------------------------- | --------------- |
| Connections, in all and from one address    | `MAX_CONNECTIONS`, `MAX_CONNECTIONS_PER_ADDRESS`   | 1,000 and 8     |
| New codes a minute from one address         | `CLAIMS_PER_MINUTE_PER_ADDRESS`                    | 10              |
| Joins a minute, from one address and in all | `JOINS_PER_MINUTE_PER_ADDRESS`, `JOINS_PER_MINUTE` | 10 and 60       |
| Codes that wait at once                     | `MAX_WAITING_CODES`                                | 200             |
| Transfers at once                           | `MAX_TRANSFERS`                                    | 16              |
| Speed of all transfers together             | `MAX_BYTES_PER_SECOND`                             | 80 MiB/s        |
| Time with nothing moving, and time in all   | `TRANSFER_IDLE_SECONDS`, `TRANSFER_MAX_SECONDS`    | 15 min and 12 h |

An IPv6 address counts together with the rest of its network, because one home has a whole network of them.

A transfer can have at most 50 files. A folder counts as one, because it goes as a zip.

## Watch it

`/api/health` answers 200 with the version when the server and its database work, and 503 when the database doesn't:

```bash
curl http://localhost:3000/api/health
```

The logs are one line of JSON for each event, with no addresses and no room numbers:

```bash
docker compose logs --follow drop
```

Set `SENTRY_DSN` to send errors to Sentry, or to a service that works like it. The request and the visitor's address are left out.

## Problems

**"Drop needs a secure address."** The page was opened over `http` on another device. Browsers only allow encryption on `https`, or on `localhost`. [Put Drop on a domain](../README.md#put-it-on-a-domain).

**Everything answers "otherSite", or a page never connects.** `PUBLIC_ORIGIN` isn't the address in the browser's address bar. It has to match exactly, with `https://` and any port.

**The server doesn't start.** `docker compose logs drop` names each setting in `.env` that needs fixing. A `$` in the password is a common cause, because Docker Compose reads it as the start of a variable.

**Everyone is told that there were too many tries.** With a proxy in front and `TRUSTED_PROXIES=0`, every visitor has the proxy's address and shares one limit. Set it to 1.

**The forgotten password.** Set a new `OWNER_PASSWORD` in `.env` and run `docker compose up --detach`. That also signs the owner out everywhere. Invites carry on.

**A lost phone or laptop.** Open Settings and press "Sign out everywhere", or run `drop logout --everywhere`.

**A transfer stops when a phone locks.** The phone has paused the browser. Keep the screen on, and send again with a new code. Drop asks the phone to stay on, and some power-saving modes refuse.

**The daily limit is used up.** Raise it on the settings page. It counts from the next code.
