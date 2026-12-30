# Drop

[![npm version](https://img.shields.io/npm/v/%40jamesmddoyle%2Fdrop?color=124ec7)](https://www.npmjs.com/package/@jamesmddoyle/drop)
[![CI](https://github.com/jmmd2000/drop/actions/workflows/ci.yml/badge.svg)](https://github.com/jmmd2000/drop/actions/workflows/ci.yml)
[![Licence](https://img.shields.io/badge/licence-MIT-124ec7)](LICENSE)

Drop sends files from one device to another with a short code. The sending device encrypts the files, and the receiving device decrypts them. The server between the devices cannot read the files. You run the server yourself. You can send from a browser or a terminal, on a phone or a computer.

![Drop's start page, with a code for sending files to this computer](docs/start-page.png)

**Warning:** Do not use Drop where a mistake can cause harm to a person. Nobody has audited it. The key exchange follows a published standard, but I wrote its code and the rest of Drop myself. I have not tested Drop on a real iPhone.

## Other tools

[croc](https://github.com/schollz/croc) and [magic-wormhole](https://github.com/magic-wormhole/magic-wormhole) also send files with a short code. More people have examined their code. They run in a terminal. Drop also runs in a browser, so you and the person you send to do not need to install it.

## Features

- Share a code such as `75-rib-security`, a link or a QR code.
- Send files with a code, or ask for files with a code. A person who gets a code never needs an account.
- Send a folder as one zip file.
- Give other people invites to start sends. Each invite has limits on sends, days and gigabytes.
- Change limits, pause transfers and see daily totals. Drop keeps no record of any single transfer.
- Install Drop as an app on Android, and send files from the share menu.
- Send and receive files from a terminal, with the same encryption.

## How it works

1. The sender asks the server for a room number and adds two random words. The number and the words are the code. The server never gets the words.
2. The receiver joins the room. The two devices use the words to agree on a key. Anyone between them gets one guess in about 4.2 million.
3. The sender sends the files through the server in encrypted chunks. The server passes the chunks on and does not keep them.
4. Both devices check that they have the same files.

```mermaid
sequenceDiagram
  participant Sender
  participant Server
  participant Receiver
  Sender->>Server: Ask for a room number
  Server->>Sender: Room number
  Note over Sender: Adds two words to make the code
  Sender-->>Receiver: Share the code in private, outside Drop
  Receiver->>Server: Join the room
  Note over Sender,Receiver: Use the words to agree on a key
  Sender->>Server: Encrypted chunks
  Server->>Receiver: Encrypted chunks
  Note over Sender,Receiver: Check that the files are the same
```

Both devices must be online at the same time.

The server can see:

- the address of each device
- the room number
- when a transfer happens
- how much data moves
- the number of files and their sizes

It cannot see what is in the files, or their names. The device that made the code also tells the server how the transfer ended.

The server stores your limits, your invites, daily totals and a key that keeps people signed in. It never stores an address or anything about a single transfer.

A code works once, for the first person who uses it. If the wrong person uses it first, that person can take the files or send you other files. Share the code in private.

The website comes from the same server. You must trust the person who runs the server to serve the real website. The [threat model](docs/threat-model.md) lists what Drop protects against and what it does not.

## Run it

You need Docker with Compose.

```bash
git clone https://github.com/jmmd2000/drop.git
cd drop
cp .env.example .env
```

Open `.env` and set `OWNER_PASSWORD` to a password of at least 16 characters. Then start Drop:

```bash
docker compose up --detach
```

Open http://localhost:3000 and sign in with that password. This address works only on the same computer.

### Put it on a domain

Browsers allow encryption only on an `https` address. Other devices therefore need a domain and a reverse proxy, which is a server in front of Drop that handles `https`. [Caddy](https://caddyserver.com) gets a certificate automatically.

```mermaid
flowchart LR
  Phone -->|https| Caddy
  Computer -->|https| Caddy
  subgraph Your server
    Caddy -->|http| Drop
    Drop --> Database[("SQLite")]
  end
```

This is the complete `Caddyfile`:

```caddyfile
drop.example.com {
	reverse_proxy localhost:3000
}
```

Then change these lines in `.env`:

```bash
PUBLIC_ORIGIN=https://drop.example.com
TRUSTED_PROXIES=1
```

Start Drop again to use the new settings:

```bash
docker compose up --detach
```

You can use a different proxy if it passes WebSockets on and adds the visitor's address to the end of `X-Forwarded-For`. If there is no proxy, keep `TRUSTED_PROXIES` at 0. If you set it to 1 without a proxy, a visitor can use a false address to avoid the limits.

[Operations](docs/operations.md) covers backups, upgrades and problems.

## Use the command line

You need Node 24 or newer.

```bash
npm install --global @jamesmddoyle/drop
```

Sign in once before you make codes:

```bash
drop login --server drop.example.com
```

| Command                           | What it does                                                                         |
| --------------------------------- | ------------------------------------------------------------------------------------ |
| `drop send photo.jpg notes.txt`   | Prints a code, a link and a QR code, and sends the files to the person who uses them |
| `drop send holiday-photos`        | Sends a folder as one zip                                                            |
| `drop receive 75-rib-security`    | Saves the files in the current folder                                                |
| `drop request`                    | Prints a code for a person who has files for you                                     |
| `drop send photo.jpg --to <code>` | Sends the file to a person who used `drop request`                                   |
| `drop logout`                     | Signs out. `--everywhere` signs out every device                                     |

`drop receive` and `drop send --to` do not need a sign-in. If you are not signed in, add `--server drop.example.com`, or use the full link instead of the code.

An invite works only in a browser. A guest cannot make a code from the command line.

## Stack

- TypeScript, in a pnpm workspace on Node 26
- Hono and `ws` for the server, with SQLite from Node
- Svelte and Vite for the website
- SPAKE2 for the key exchange, with curve arithmetic from `@noble/curves`, and AES-256-GCM from the browser and Node
- Vitest and Playwright for the tests, with Husky and lint-staged before each commit

## Development

You need Node 26 and [pnpm](https://pnpm.io).

```bash
pnpm install
cp .env.example .env
```

Set `OWNER_PASSWORD` in `.env`, then start the server and the website:

```bash
pnpm dev
```

The website is at http://localhost:5173.

| Command                 | Purpose                                                           |
| ----------------------- | ----------------------------------------------------------------- |
| `pnpm dev`              | Runs the server and the website, and restarts them on a change    |
| `pnpm build`            | Builds the server, the website and the command line tool          |
| `pnpm typecheck`        | Checks the types                                                  |
| `pnpm lint`             | Checks the code with ESLint                                       |
| `pnpm format`           | Formats the code and fixes what ESLint can                        |
| `pnpm format:check`     | Checks the format and the code, and changes nothing               |
| `pnpm test`             | Runs every test below, in this order                              |
| `pnpm test:unit`        | Tests single parts                                                |
| `pnpm test:integration` | Tests a real server with real clients                             |
| `pnpm test:e2e`         | Builds everything, and tests it in Chromium, Firefox and WebKit   |
| `pnpm check:package`    | Installs the built command line tool from its package and runs it |

The browser tests need Playwright's browsers:

```bash
pnpm --filter @drop/web exec playwright install --with-deps
```

## Docs

- [Threat model](docs/threat-model.md): what Drop protects against and what it does not.
- [Operations](docs/operations.md): stored data, backups, upgrades, limits and problems.
- [Protocol](docs/protocol.md): the information you need to write another client.
- [Security policy](SECURITY.md): how to report a security problem.
- [Changelog](CHANGELOG.md)

## Licence

[MIT](LICENSE)
