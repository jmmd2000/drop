# Drop

Drop sends files from one device to another with a short code. Files are encrypted on the device that sends them and decrypted on the device that gets them, so the server in between can't read them. You run the server yourself. You can send from a browser or a terminal, on a phone or a computer.

![Drop's start page, with a code for sending files to this computer](docs/start-page.png)

**Nobody has audited Drop.** Its key exchange follows a published standard, but the code around it was written for this project. Don't use it where a mistake could hurt someone. It hasn't been tested on a real iPhone either.

## Why not an existing tool

[croc](https://github.com/schollz/croc) and [magic-wormhole](https://github.com/magic-wormhole/magic-wormhole) send files with a short code too, and more people have looked at their code. They run in a terminal. Drop also runs in a browser, so a phone needs nothing installed, and so does the person you send to. It was also built to learn how a key exchange like theirs works.

## Features

- **Short codes:** share a code such as `75-rib-security`, a link or a QR code.
- **Both ways:** send files with a code, or ask for files with one. Someone who gets a code never needs an account.
- **Files and folders:** a folder goes as one zip.
- **Invites:** let someone else start a send, for a number of sends, days and gigabytes.
- **Settings:** change limits, pause transfers and see totals for each day, with no record of any single transfer.
- **Phone app:** install Drop on Android and send from the share menu.
- **Command line:** send and receive from a terminal, with the same encryption.

## How it works

1. The sender asks the server for a room number, and adds two random words of its own. Together they are the code. The server never gets the words.
2. The receiver joins the room. The two devices use the words to agree on a key, in a way that gives anyone in between one guess in about 4.2 million.
3. The files go through the server in encrypted pieces. It passes them on and keeps nothing.
4. Both devices check that they have the same files.

Both devices have to be online at the same time.

**What the server can see:** the address of each device, the room number, when a transfer happens and how much data moves. It can't see the files, their names or how many there are. The device that made the code also tells it how the transfer ended.

**What it keeps:** your limits, your invites and totals for each day. It never saves an address or anything about a single transfer.

**What a code protects:** a code works once, for whoever uses it first. Someone who gets it before the right person can take the files, or send you others. Share it somewhere private.

The website comes from the same server, so you trust whoever runs it to serve the real one. The [threat model](docs/threat-model.md) says what Drop protects against and what it doesn't.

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

Open http://localhost:3000 and sign in with that password. Only the same computer can open this address.

### Put it on a domain

Browsers only allow encryption on an `https` address, so other devices need a domain and a reverse proxy: a server in front of Drop that handles `https`. [Caddy](https://caddyserver.com) gets a certificate by itself. This is its whole `Caddyfile`:

```caddyfile
drop.example.com {
	reverse_proxy localhost:3000
}
```

Then change two lines in `.env`:

```bash
PUBLIC_ORIGIN=https://drop.example.com
TRUSTED_PROXIES=1
```

And start Drop again with the new settings:

```bash
docker compose up --detach
```

Any other proxy works if it passes WebSockets on and adds the visitor's address to the end of `X-Forwarded-For`. Leave `TRUSTED_PROXIES` at 0 when there is no proxy, or a visitor can make up an address and get around the limits.

[Operations](docs/operations.md) has backups, upgrades and what to do when something goes wrong.

## Use the command line

You need Node 24 or newer.

```bash
npm install --global @jamesmddoyle/drop
```

Sign in once, to make codes of your own:

```bash
drop login --server drop.example.com
```

| Command                           | What it does                                                        |
| --------------------------------- | ------------------------------------------------------------------- |
| `drop send photo.jpg notes.txt`   | Prints a code, a link and a QR code, and sends to whoever uses them |
| `drop send holiday-photos`        | Sends a folder as one zip                                           |
| `drop receive 75-rib-security`    | Gets the files into this folder                                     |
| `drop request`                    | Prints a code for someone who has files for you                     |
| `drop send photo.jpg --to <code>` | Sends to someone who used `drop request`                            |
| `drop logout`                     | Signs out. `--everywhere` signs out every device                    |

`drop receive` and `drop send --to` need no sign-in. Without one, add `--server drop.example.com`, or give the whole link in place of the code.

## Stack

- TypeScript, in a pnpm workspace on Node 26
- Hono and `ws` for the server, with SQLite from Node itself
- Svelte and Vite for the website
- SPAKE2 for the key exchange, from `@noble/curves`, and AES-256-GCM from the browser and Node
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

- [Threat model](docs/threat-model.md): what Drop protects against, and what it doesn't.
- [Operations](docs/operations.md): what's stored, backups, upgrades, limits and problems.
- [Protocol](docs/protocol.md): everything needed to write another client.
- [Security policy](SECURITY.md): how to report a security problem.
- [Changelog](CHANGELOG.md)

## Licence

[MIT](LICENSE)
