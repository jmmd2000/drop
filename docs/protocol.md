# Protocol

## Codes

A code looks like `75-rib-security`. It has three parts, joined by hyphens.

- **Room number** (`75`): a room from 1 to 999, then a check digit. It is public.
- **Two words** (`rib-security`): picked at random from the 2,048-word [BIP-39 English list](https://github.com/bitcoin/bips/blob/master/bip-0039/english.txt). They are the secret part of the code. Every word is equally likely, so two words give about 4.2 million pairs, or 22 bits.

The check digit is a [Luhn digit](https://en.wikipedia.org/wiki/Luhn_algorithm). It catches any single wrong digit and most swaps of two neighbouring digits. It does not catch a missing digit, and it adds no secret.

A client accepts a code in any letter case, with spaces or hyphens between the parts, and turns it into the normal form: lower case, joined by hyphens. It refuses a code with a wrong check digit or a word that is not in the list before it sends anything.

### Links

A code can go in a link to the server's site, after the `#`: `https://drop.example.com/#75-rib-security`. A browser never sends that part to the server. A client that is given a link takes the server's address and the code from it.

## Signing in

Only a client that asks for a room number needs this. It posts JSON to `/api/sign-in` on the server's site, with the site's own address in the `Origin` header:

```json
{ "password": "the owner's password", "client": "commandLine" }
```

The answer is `{ "token": "..." }`. The token lasts a year, until the owner's password changes or the owner signs out everywhere. A failure has a status of 400 or more and a body such as `{ "error": "wrongPassword" }`. The other errors are `rateLimited`, after five wrong passwords in 15 minutes, `busy` and `badRequest`.

A browser sends `"client": "browser"` and gets a cookie in place of the token. A guest's browser gets one from an invite's link.

## Meeting

Both clients open a WebSocket to the server at `/ws`. The server's part of the conversation is JSON text messages, and it never sees the words of a code.

A client sends one message, within 10 seconds of connecting:

| Message | Fields                          | Meaning                                     |
| ------- | ------------------------------- | ------------------------------------------- |
| `claim` | `version`, `token`, `role`      | Asks for a room number to share             |
| `join`  | `version`, `roomNumber`, `role` | Joins the client waiting on the room number |

The `role` is what the client will do with the files: `sender` or `receiver`. It can be left out, and then a claim is from the sender and a join is from the receiver. A claim from a `receiver` asks for files. Only the owner can make one, and it lasts an hour, unless the owner changes that. The two sides must have different roles. The server refuses a join with the same role as `sameRole` and leaves the room as it was, so a client can find out which kind of code it has by trying to join.

Only a claim needs a sign-in, because no transfer starts without one. The command line puts its token in the `claim` message. A browser leaves `token` out, and the server uses the cookie from the request that opened the socket. It checks the cookie when the claim arrives, so a socket that was opened earlier can't outlive the sign-in.

The server answers with these:

| Message    | Fields                      | Meaning                                                                        |
| ---------- | --------------------------- | ------------------------------------------------------------------------------ |
| `claimed`  | `roomNumber`, `expiresInMs` | The room number is yours until someone joins or the time runs out              |
| `paired`   |                             | The other side is there. From now on, clients send binary data, and one report |
| `peerLeft` |                             | The other side has gone                                                        |
| `error`    | `code`                      | The server ended the connection, and why                                       |

| Error code          | Meaning                                                                                                     |
| ------------------- | ----------------------------------------------------------------------------------------------------------- |
| `protocolError`     | A message the server doesn't accept, or none in time                                                        |
| `upgradeRequired`   | The client's `version` is not the server's, which is 1                                                      |
| `signInRequired`    | Only someone who is signed in can start a transfer                                                          |
| `signedOut`         | The owner ended every sign-in, and this connection used one of them                                         |
| `ownerOnly`         | Only the owner can claim as the receiver                                                                    |
| `inviteUsedUp`      | The guest has no sends left                                                                                 |
| `inviteExpired`     | The guest's invite has run out                                                                              |
| `inviteRevoked`     | The owner has ended the guest's invite                                                                      |
| `inviteInUse`       | The guest already has a code that is waiting                                                                |
| `notFound`          | Nobody is waiting on that room number                                                                       |
| `sameRole`          | Both sides want to send, or both want to receive                                                            |
| `expired`           | Nobody joined in time: 10 minutes, or an hour when the claim asked for files, unless the owner changes that |
| `busy`              | Every room number or every transfer slot is taken                                                           |
| `rateLimited`       | Too many connections, claims or joins, from this address or from everyone                                   |
| `transferIdle`      | Nothing moved between the two sides for 15 minutes                                                          |
| `transferTooLong`   | The transfer took more than 12 hours                                                                        |
| `transferTooBig`    | The transfer moved more bytes than the server allows                                                        |
| `dailyLimitReached` | This address, or everyone together, has used up what the server moves in a day                              |
| `paused`            | The host has stopped new transfers for now                                                                  |
| `serverStopping`    | The server is stopping. Running transfers get 25 seconds to finish                                          |

The server sends a WebSocket ping every 25 seconds, and drops a client that has sent nothing at all since the last one. It ends a transfer when nothing has moved for 15 minutes, and after 12 hours in any case.

After `paired`, the server passes each binary message to the other side without reading it. A binary message over 64,030 bytes ends the connection. So does any text message except the report. When one side falls behind, or a speed limit is reached, the server stops reading from the other side for a while.

The server can't tell how a transfer ended, so the client that made the code says so just before it closes the connection: `{ "type": "report", "outcome": "finished" }`. It says nothing else, and the server only adds one to that day's total. A second report, or one from the other side, is a `protocolError`. When the other side has gone first, the server waits one second for the report before it closes. A transfer with no report counts as `connectionLost`.

| Outcome          | Meaning                                                     |
| ---------------- | ----------------------------------------------------------- |
| `finished`       | Both sides have every file                                  |
| `declined`       | The receiver said no                                        |
| `cancelled`      | A person stopped it, on either side                         |
| `wrongCode`      | The two sides had different codes                           |
| `connectionLost` | The other side left, or stopped answering                   |
| `failed`         | Anything else, such as a full disk or a limit of the server |

A room number can be joined once. The server removes it at the first join, so each code gives an attacker one guess. A join that is refused as `busy`, `rateLimited` or `sameRole` doesn't use the room number up. The receiver can try again, and this client does so every 15 seconds for up to 10 minutes.

## Key exchange

The two sides turn the code into a shared key with SPAKE2 ([RFC 9382](https://www.rfc-editor.org/rfc/rfc9382)), on P-256 with SHA-256, HKDF and HMAC, and the RFC's own M and N points. The sender of the files is A and the receiver is B, whichever of them claimed the code.

- `idA` is `drop/1/sender`, `idB` is `drop/1/receiver`, and `aad` is `drop/1`.
- `w = HKDF-SHA256(ikm = the code in normal form i.e. "75-rib-security", salt = "drop/1/w", info = "", length = 40) % ORDER`
- A picks a new random secret `x` and sends `pA = x·P + w·M`. B picks `y` and sends `pB = y·P + w·N`.
- Points are sent uncompressed: 65 bytes, starting with `04`. A side refuses a peer value in any other form, a point that is not on the curve, and a value that leaves nothing once the mask comes off.
- Each side works out the shared point `K`, then the transcript: `idA`, `idB`, `pA`, `pB`, `K` and `w`, each after its length as an 8-byte little-endian number. `K` is uncompressed, and `w` is 32 big-endian bytes.
- The first 16 bytes of the transcript's SHA-256 are the key, `Ke`. The last 16 are `Ka`.
- `KcA || KcB = HKDF-SHA256(ikm = Ka, salt = "", info = "ConfirmationKeys" || aad, length = 32)`. Each side's confirmation is `HMAC-SHA256(Kc, transcript)`.

The order is: A sends `pA`, B sends `pB`, B sends its confirmation, A checks it and sends its own, then B checks that. Confirmations are compared in constant time. One that doesn't match means the codes differ. When A finds that, it sends a `wrongCode` frame in place of its confirmation, so that both sides know.

The four test vectors in RFC 9382 check every step except the first, they give `w` directly.

### A short-code is enough

Nothing that crosses the network lets anyone test a guessed code. To test a guess, an attacker has to take part in an exchange as one side, and the confirmation tells them only whether that one guess was right. So each exchange gives an attacker one guess in about 4.2 million. RFC 9382 suggests a deliberately slow hash for `w`, to protect stored passwords. Drop stores no passwords, so HKDF is enough.

## Session keys

`Ke` is never used to encrypt anything itself. Each side makes one key per job from it: `HKDF-SHA256(ikm = Ke, salt = "", info = label, length = 32)`.

| Label                     | Key                 | Used for                               |
| ------------------------- | ------------------- | -------------------------------------- |
| `drop/1/control/sender`   | controlFromSender   | Control messages from the sender (A)   |
| `drop/1/control/receiver` | controlFromReceiver | Control messages from the receiver (B) |
| `drop/1/data`             | data                | File data                              |

Only one side ever encrypts with each key, so a counter used as the nonce can never repeat under the same key.

## Frames

Every binary message between the two sides is a frame. Its first byte is the frame type, and each type has a fixed layout. Numbers in frames are big-endian. Types are numbered in the order they are added.

| Type | Name         | Body                                                                                                                                                 |
| ---- | ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1    | control      | 8-byte counter, then the encrypted JSON and its 16-byte tag                                                                                          |
| 2    | chunk        | 4-byte file number, 8-byte chunk number, 1 byte that is 1 for the file's last chunk and 0 for any other, then the encrypted data and its 16-byte tag |
| 3    | publicValue  | `pA` or `pB`, 65 bytes                                                                                                                               |
| 4    | confirmation | 32 bytes                                                                                                                                             |
| 5    | wrongCode    | Nothing                                                                                                                                              |
| 6    | cancelled    | Nothing                                                                                                                                              |

A frame of an unknown type, or of the wrong size, is refused.

## Control messages

A control message is JSON of at most 64,000 bytes, so a whole control frame is at most 64,025 bytes. It is encrypted with AES-256-GCM:

- The key is `controlFromSender` or `controlFromReceiver`, for the side that sends it.
- The nonce is 4 zero bytes, then the counter as 8 big-endian bytes.
- The AAD is `drop/1/control`.

Each direction counts its own messages from 0. The receiver accepts only the next counter, so a repeated, missing or reordered message fails. A message that fails its tag check, isn't JSON, or isn't a message the receiver expects also fails. Any failure ends the session.

The messages, in the order they are used:

| Message        | From     | Fields               | Meaning                                                                                  |
| -------------- | -------- | -------------------- | ---------------------------------------------------------------------------------------- |
| `capabilities` | Both     | `paths`              | The paths this side can use. `relay` is the only one so far                              |
| `path`         | Sender   | `path`               | The path the sender picked, from the ones both sides have                                |
| `offer`        | Sender   | `files`              | 1 to 50 files, each with a `name`, a `size` in bytes and a MIME `type` that can be empty |
| `accept`       | Receiver |                      | The receiver wants the files                                                             |
| `decline`      | Receiver |                      | The receiver doesn't want them, and the session ends                                     |
| `acknowledge`  | Receiver | `chunks`             | How many chunks it has written, over the whole session                                   |
| `fileSent`     | Sender   | `fileNumber`, `hash` | Every chunk of the file is sent, and this is its SHA-256 as hex                          |
| `fileReceived` | Receiver | `fileNumber`, `hash` | The whole file is written, and this is its SHA-256 as hex                                |
| `done`         | Both     |                      | The sender sends it after the last file, and the receiver answers with the same          |
| `cancel`       | Both     | `reason`             | This side has ended the transfer, and why                                                |

A side ignores a path or a field it doesn't know, so a later version can add a path and still work with this one.

A folder is sent as one file: a zip with the folder's name and `.zip` at the end. The protocol knows nothing about it.

A file name is 1 to 255 bytes of UTF-8. It can't have control characters or direction overrides (U+202A to U+202E and U+2066 to U+2069). Both sides check this. The receiver must still treat a name as hostile before it creates a file, because it can hold a path.

## File chunks

A file is cut into chunks of 64,000 bytes, and the last chunk holds what is left. A file that is an exact multiple of 64,000 bytes has no extra empty chunk. An empty file is one empty last chunk. A full chunk frame is 64,030 bytes.

Files are numbered from 0 in the order they are offered, and each file's chunks are numbered from 0. Each chunk is encrypted with AES-256-GCM:

- The key is `data`.
- The nonce is the 4-byte file number, then the 8-byte chunk number. A file number is used once in a session, because sending it again would repeat a nonce.
- The AAD is `drop/1/chunk`, then the 13 bytes of the frame between the type byte and the encrypted data.

The receiver knows each file's size before it starts, so it knows how many chunks to expect and the size of each. It accepts only the next chunk of the current file. A chunk that is moved, swapped, repeated, changed or missing fails, and so does one with the wrong size or the wrong last-chunk byte. Any failure ends the session.

Each side works out the SHA-256 of the unencrypted file as the chunks go past.

## Transfer

After `accept`, the files go one after another. For each file:

1. The sender sends its chunks.
2. The receiver writes each chunk, and sends `acknowledge` after every 8 chunks and after the file's last chunk.
3. The sender sends `fileSent` with the file's hash.
4. The receiver checks that its own hash is the same, keeps the file and sends `fileReceived`. A file that fails a check is removed.
5. The sender checks the hash in `fileReceived`, then starts the next file.

The sender stops when 128 chunks are out with no acknowledgement, which is about 8 MB. A client that has more than 192 frames waiting to be read ends the session, because an honest peer never gets that far ahead.

The handshake, the choice of path and the offer must all arrive within 30 seconds of being paired, or the session ends. A person can then take any time to answer the offer.

While the sender waits for an answer, it ends the session if it hears nothing from the receiver for 60 seconds. An answer is due when 8 or more chunks are out, and after `fileSent` and `done`. The WebSocket pings can't show this, because a browser tab that has hung still answers them.

## Cancelling

Either side can end the session at any point after it's paired. It sends `cancel` with a reason:

| Reason        | Meaning                                      |
| ------------- | -------------------------------------------- |
| `cancelled`   | A person cancelled                           |
| `stalled`     | The other side stopped answering             |
| `saveFailed`  | The receiver couldn't write a file           |
| `readFailed`  | The sender couldn't read a file              |
| `fileChanged` | A file was no longer the size in the offer   |
| `corrupt`     | Something from the other side failed a check |

It waits at most one second for that to go out, then closes. During the handshake there are no keys yet, so it sends a `cancelled` frame instead. The server can read that frame, and could forge one, but it could also just drop the connection.

A client reads all the time, even while a person is deciding, so it sees a cancel at once. A receiver that is cancelled removes the file it was writing. Files that are already complete stay.

## Test vectors

`packages/protocol/src/crypto/fixtures/vectors.json` holds one worked example of every step above. A Python script works it out, and shares no code with the TypeScript, so the two must agree on every label and layout. The script also reproduces the first test vector in RFC 9382. To run it, with [uv](https://docs.astral.sh/uv/) installed:

```sh
uv run packages/protocol/scripts/generate_vectors.py
```
