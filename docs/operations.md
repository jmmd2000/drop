# Operations

This page is for the owner of a Drop server that runs with the `docker-compose.yml` in this repo. Run every command from the repo's folder.

## What is stored

Drop never stores files. One SQLite database, in the `data` volume, holds this data:

| What              | Details                                                                                                                        |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Transfer settings | The limits from the settings page, and whether transfers are paused                                                            |
| Invites           | The name you gave, the limits, the number of used sends and a hash of the secret. Drop removes an invite 30 days after it ends |
| Daily totals      | How much data moved, how transfers ended and how many were refused. They contain nothing about a single transfer               |
| A signing key     | Drop makes it on the first start. It keeps people signed in                                                                    |

The password and the settings that need a restart are in `.env`. `.env.example` explains each one.

## Backups

Without a backup, Drop still works after you lose the data. Everyone must sign in again, and the invites, limits and totals are lost. To make a safe copy while the server runs:

```bash
docker compose exec drop node -e 'const { DatabaseSync, backup } = require("node:sqlite"); backup(new DatabaseSync("/data/drop.sqlite"), "/data/backup.sqlite")'
docker compose cp drop:/data/backup.sqlite ./drop-backup.sqlite
```

The copy contains the signing key. Keep it as private as the password. Keep a copy of `.env` too.

To restore a backup:

```bash
docker compose stop
docker compose run --rm --no-deps --volume ./drop-backup.sqlite:/backup.sqlite:ro drop node -e 'const fs = require("node:fs"); for (const end of ["", "-wal", "-shm"]) fs.rmSync("/data/drop.sqlite" + end, { force: true }); fs.copyFileSync("/backup.sqlite", "/data/drop.sqlite")'
docker compose up --detach
```

## Upgrades

The [changelog](../CHANGELOG.md) lists the changes. To get the latest version:

```bash
git pull
docker compose pull
docker compose up --detach
```

Running transfers get 25 seconds to finish. Sign-ins and invites stay valid.

To stay on one version, set `DROP_VERSION` in `.env`, such as `DROP_VERSION=1.0.0`. The server and the command line tool can have different versions. If the versions do not work together, the tool tells you to update the older one.

To undo an upgrade, set `DROP_VERSION` to the version before it. That version still works with the upgraded database.

## Limits

The owner changes these limits on the settings page. A change applies from the next code or transfer:

| Limit                               | Default    |
| ----------------------------------- | ---------- |
| Code to send files expires after    | 10 minutes |
| Code to receive files expires after | 60 minutes |
| Size limit per transfer             | 20 GB      |
| Speed limit per transfer            | 40 MB/s    |
| Daily limit per IP address          | 50 GB      |
| Daily limit for everyone            | 200 GB     |

A day ends at midnight UTC. Drop counts data once, but the server receives it and sends it on. Your hosting provider can count it twice.

These limits protect the server. They are in `.env` and need a restart:

| Limit                                       | Setting                                            | Default         |
| ------------------------------------------- | -------------------------------------------------- | --------------- |
| Connections, in all and from one address    | `MAX_CONNECTIONS`, `MAX_CONNECTIONS_PER_ADDRESS`   | 1,000 and 8     |
| New codes a minute from one address         | `CLAIMS_PER_MINUTE_PER_ADDRESS`                    | 10              |
| Joins a minute, from one address and in all | `JOINS_PER_MINUTE_PER_ADDRESS`, `JOINS_PER_MINUTE` | 10 and 60       |
| Codes that wait at the same time            | `MAX_WAITING_CODES`                                | 200             |
| Transfers at the same time                  | `MAX_TRANSFERS`                                    | 16              |
| Speed of all transfers together             | `MAX_BYTES_PER_SECOND`                             | 80 MiB/s        |
| Time without data, and time in all          | `TRANSFER_IDLE_SECONDS`, `TRANSFER_MAX_SECONDS`    | 15 min and 12 h |

The limits count all IPv6 addresses in one network as one address, because one home has a whole network of them.

A transfer can have at most 50 files. A folder is one zip file and counts as one.

## Health and logs

`/api/health` answers 200 and the version when the server and its database work. It answers 503 when the database does not work:

```bash
curl http://localhost:3000/api/health
```

The logs have one line of JSON for each event. They contain no addresses and no room numbers. If a request fails because of a fault in the server, the log also contains the full error:

```bash
docker compose logs --follow drop
```

To send errors to Sentry or a compatible service, set `SENTRY_DSN`. Drop removes the request and the visitor's address from each error.

## Problems

### "Drop needs a secure address"

You opened the page over `http` on another device. Browsers allow encryption only on `https` or on `localhost`. [Put Drop on a domain](../README.md#put-it-on-a-domain).

### "otherSite" errors, or a page that does not connect

`PUBLIC_ORIGIN` is not the same as the address in the browser's address bar. It must match exactly, with `https://` and any port.

### Server start failure

`docker compose logs drop` names each setting in `.env` that has a problem. A common cause is a `$` in the password, because Docker Compose reads it as the start of a variable.

### "Too many tries" for every visitor

With a proxy in front and `TRUSTED_PROXIES=0`, every visitor has the proxy's address and shares one limit. Set `TRUSTED_PROXIES` to 1.

### Forgotten password

1. Set a new `OWNER_PASSWORD` in `.env`.
2. Run `docker compose up --detach`.

This also signs the owner out everywhere. Invites stay valid.

### Lost phone or laptop

Open Settings and press "Sign out everywhere", or run `drop logout --everywhere`.

### Transfer that stops when a phone locks

The phone paused the browser. Keep the screen on, and send the files again with a new code. Drop asks the phone to keep the screen on, but some power-saving modes refuse.

### Daily limit reached

Increase the limit on the settings page. The new limit applies from the next code.
