# Protocol

## Codes

A code looks like `75-rib-security`. Hyphens join its parts:

- The room number (`75`) is a room from 1 to 999, then a check digit. It is public.
- The two words (`rib-security`) are the secret part of the code. The client that makes the code picks them at random from the 2,048-word [BIP-39 English list](https://github.com/bitcoin/bips/blob/master/bip-0039/english.txt). Every word is equally likely. Two words give about 4.2 million pairs, or 22 bits.

The check digit is a [Luhn digit](https://en.wikipedia.org/wiki/Luhn_algorithm). It catches any single wrong digit and most swaps of two adjacent digits. It does not catch a missing digit. It does not make the code harder to guess.

A client accepts a code in any letter case, with spaces or hyphens between the parts. It changes the code to lower case with hyphens between the parts. This is the normal form. Before it sends anything, the client refuses a code with a wrong check digit or a word that is not in the list.

### Links

A link to the server's site can contain a code after the `#`, such as `https://drop.example.com/#75-rib-security`. A browser never sends that part to the server. A client that gets a link reads the server's address and the code from it.

## Sign-in

A client must sign in only if it asks for a room number. It posts JSON to `/api/sign-in` on the server's site, with the site's own address in the `Origin` header:

```json
{ "password": "the owner's password", "client": "commandLine" }
```

The answer is `{ "token": "..." }`. The token is valid for one year. It stops working earlier if the owner's password changes or the owner signs out everywhere.

A failure has a status of 400 or more and a body such as `{ "error": "wrongPassword" }`. Other errors include:

- `rateLimited`, after five wrong passwords in 15 minutes
- `busy`, when too many sign-ins happen at the same time
- `badRequest`
- `otherSite`, when the `Origin` header is wrong

A browser sends `"client": "browser"` and gets a cookie instead of the token. A guest's browser gets a cookie from an invite link.

## Connection

Both clients open a WebSocket to the server at `/ws`. The server and the clients exchange JSON text messages. The server never sees the words of a code.

Within 10 seconds of the connection, a client sends one of these messages:

| Message | Fields                          | Meaning                                        |
| ------- | ------------------------------- | ---------------------------------------------- |
| `claim` | `version`, `token`, `role`      | Asks for a room number to share                |
| `join`  | `version`, `roomNumber`, `role` | Joins the client that waits on the room number |

The `role` says what the client does with the files: `sender` or `receiver`. If a client leaves it out, a claim is from the sender and a join is from the receiver. The two sides must have different roles.

A claim from a `receiver` asks for files. Only the owner can make one. It lasts an hour, unless the owner changes that limit.

If a join has the same role as the claim, the server refuses it with `sameRole` and leaves the room as it was. A client can try to join to find out which type of code it has.

Only a claim needs a sign-in, because no transfer starts without a claim. The command line tool puts its token in the `claim` message. A browser leaves `token` out, and the server uses the cookie from the request that opened the socket. The server checks the cookie when the claim arrives. A socket that opened earlier cannot make a claim after the sign-in ends.

The server answers with these messages:

| Message    | Fields                      | Meaning                                                                                                             |
| ---------- | --------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `claimed`  | `roomNumber`, `expiresInMs` | The client has the room number until another client joins or the time ends                                          |
| `paired`   |                             | The other side has joined. After this, clients send binary data, and the client that made the code sends one report |
| `peerLeft` |                             | The other side has disconnected                                                                                     |
| `error`    | `code`                      | The server ended the connection. The `code` gives the reason                                                        |

| Error code          | Meaning                                                                                                                  |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `protocolError`     | The client sent a message that the server does not accept, or sent nothing in time                                       |
| `upgradeRequired`   | The client's `version` is not the server's, which is 1                                                                   |
| `signInRequired`    | Only someone who is signed in can start a transfer                                                                       |
| `signedOut`         | The owner ended every sign-in, and this connection used one of them                                                      |
| `ownerOnly`         | Only the owner can claim as the receiver                                                                                 |
| `inviteUsedUp`      | The guest has no sends left                                                                                              |
| `inviteExpired`     | The guest's invite has expired                                                                                           |
| `inviteRevoked`     | The owner has ended the guest's invite                                                                                   |
| `inviteInUse`       | The guest already has a code that is waiting                                                                             |
| `notFound`          | Nobody is waiting on that room number                                                                                    |
| `sameRole`          | Both sides want to send, or both want to receive                                                                         |
| `expired`           | Nobody joined in time. The limit is 10 minutes, or an hour when the claim asked for files, unless the owner changes it   |
| `busy`              | The server has reached its limit of waiting codes or of transfers, or the guest who made the code already has a transfer |
| `rateLimited`       | Too many connections, claims or joins, from this address or from everyone                                                |
| `transferIdle`      | Nothing moved between the two sides for 15 minutes                                                                       |
| `transferTooLong`   | The transfer took more than 12 hours                                                                                     |
| `transferTooBig`    | The transfer moved more bytes than the server allows                                                                     |
| `dailyLimitReached` | This address, or everyone together, has reached the daily limit                                                          |
| `paused`            | The owner has paused new transfers                                                                                       |
| `serverStopping`    | The server is stopping. Running transfers get 25 seconds to finish                                                       |

This diagram shows a transfer in which the sender made the code:

```mermaid
sequenceDiagram
  participant Sender
  participant Server
  participant Receiver
  Sender->>Server: claim
  Server->>Sender: claimed, with the room number
  Sender-->>Receiver: The code, outside Drop
  Receiver->>Server: join, with the room number
  Server->>Sender: paired
  Server->>Receiver: paired
  Note over Sender,Receiver: Binary frames pass through the server
  Sender->>Server: report, with the outcome
  Note over Sender,Receiver: Both sides close the connection
```

The server sends a WebSocket ping every 25 seconds. It disconnects a client that has sent nothing since the last ping. It ends a transfer after 15 minutes without data, and always after 12 hours.

The time from `paired` until the connection ends is a session. During a session, the server passes each binary message to the other side without reading it. A binary message over 64,030 bytes ends the connection. Any text message except the report also ends it. When one side is slow, or the transfer reaches a speed limit, the server stops reading from the other side for a time.

The server cannot tell how a transfer ended. The client that made the code sends a report just before it closes the connection: `{ "type": "report", "outcome": "finished" }`. The report contains nothing else. The server only adds one to that day's total.

A second report, or a report from the other side, is a `protocolError`. If the other side disconnects first, the server waits one second for the report before it closes the connection. A transfer without a report counts as `connectionLost`.

| Outcome          | Meaning                                                     |
| ---------------- | ----------------------------------------------------------- |
| `finished`       | Both sides have every file                                  |
| `declined`       | The receiver declined the files                             |
| `cancelled`      | A person on either side stopped it                          |
| `wrongCode`      | The two sides had different codes                           |
| `connectionLost` | The other side left, or stopped answering                   |
| `failed`         | Anything else, such as a full disk or a limit of the server |

A room number can be joined once. The server removes it at the first join, so each code gives an attacker one guess. If the server refuses a join with `busy`, `rateLimited` or `sameRole`, the room number still works. The client can try again. After `busy` or `rateLimited`, Drop's own clients try again every 15 seconds for up to 10 minutes.

## Key exchange

The two sides turn the code into a shared key with SPAKE2 ([RFC 9382](https://www.rfc-editor.org/rfc/rfc9382)). Drop uses P-256 with SHA-256, HKDF and HMAC, and the M and N points from the RFC. The sender of the files is always A, and the receiver is always B. This does not depend on which side claimed the code.

- `idA` is `drop/1/sender`, `idB` is `drop/1/receiver`, and `aad` is `drop/1`.
- `w = HKDF-SHA256(ikm = the code in normal form i.e. "75-rib-security", salt = "drop/1/w", info = "", length = 40) % ORDER`
- A picks a new random secret `x` and sends `pA = x·P + w·M`. B picks `y` and sends `pB = y·P + w·N`.
- Points are uncompressed: 65 bytes that start with `04`. A side refuses a peer value in any other form, or a point that is not on the curve. It also refuses a value that becomes the point at infinity after it subtracts `w·M` or `w·N`.
- Each side calculates the shared point `K`, then the transcript. The transcript is `idA`, `idB`, `pA`, `pB`, `K` and `w`, in that order. The length of each value comes before it, as an 8-byte little-endian number. `K` is uncompressed, and `w` is 32 big-endian bytes.
- The first 16 bytes of the transcript's SHA-256 are the key, `Ke`. The last 16 are `Ka`.
- `KcA || KcB = HKDF-SHA256(ikm = Ka, salt = "", info = "ConfirmationKeys" || aad, length = 32)`. Each side's confirmation is `HMAC-SHA256(Kc, transcript)`.

The two sides send the values in this order:

1. A sends `pA`.
2. B sends `pB`.
3. B sends its confirmation.
4. A checks B's confirmation and sends its own.
5. B checks A's confirmation.

Each side compares confirmations in constant time. If a confirmation does not match, the codes are different. If A finds this, it sends a `wrongCode` frame instead of its confirmation. The frame tells B that the codes are different.

The four test vectors in RFC 9382 check every step except the calculation of `w`. They give `w` directly.

### Guesses

Data that crosses the network does not let anyone test a guess at the code. To test a guess, an attacker must take part in an exchange as one side. The confirmation tells the attacker only whether that one guess was right. Each exchange gives an attacker one guess in about 4.2 million.

RFC 9382 suggests a slow hash for `w`, to protect stored passwords. Drop stores no passwords and uses HKDF.

## Session keys

The two sides never encrypt anything with `Ke` directly. Each side makes one key for each purpose from it: `HKDF-SHA256(ikm = Ke, salt = "", info = label, length = 32)`.

| Label                     | Key                 | Used for                               |
| ------------------------- | ------------------- | -------------------------------------- |
| `drop/1/control/sender`   | controlFromSender   | Control messages from the sender (A)   |
| `drop/1/control/receiver` | controlFromReceiver | Control messages from the receiver (B) |
| `drop/1/data`             | data                | File data                              |

Only one side encrypts with each key. A counter used as the nonce can never repeat under the same key.

## Frames

Every binary message between the two sides is a frame. The first byte is the frame type, and each type has a fixed layout. Numbers in frames are big-endian. A new type gets the next number.

| Type | Name         | Body                                                                                                                                                 |
| ---- | ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1    | control      | 8-byte counter, then the encrypted JSON and its 16-byte tag                                                                                          |
| 2    | chunk        | 4-byte file number, 8-byte chunk number, 1 byte that is 1 for the file's last chunk and 0 for any other, then the encrypted data and its 16-byte tag |
| 3    | publicValue  | `pA` or `pB`, 65 bytes                                                                                                                               |
| 4    | confirmation | 32 bytes                                                                                                                                             |
| 5    | wrongCode    | Nothing                                                                                                                                              |
| 6    | cancelled    | Nothing                                                                                                                                              |

A client refuses a frame that has an unknown type or the wrong size.

## Control messages

A control message is JSON of at most 64,000 bytes. A complete control frame is at most 64,025 bytes. AES-256-GCM encrypts the message:

- The key is `controlFromSender` for messages from the sender, and `controlFromReceiver` for messages from the receiver.
- The nonce is 4 zero bytes, then the counter as 8 big-endian bytes.
- The AAD is `drop/1/control`.

Each direction counts its own messages from 0. The side that gets a message accepts only the next counter. A repeated, missing or reordered message fails. A message also fails if:

- its tag check fails
- it is not JSON
- the side does not expect it

Any failure ends the session.

The messages, in the order they are used:

| Message        | From     | Fields               | Meaning                                                                                  |
| -------------- | -------- | -------------------- | ---------------------------------------------------------------------------------------- |
| `capabilities` | Both     | `paths`              | The paths this side can use. The only path is `relay`                                    |
| `path`         | Sender   | `path`               | The path that the sender picked from the paths both sides have                           |
| `offer`        | Sender   | `files`              | 1 to 50 files, each with a `name`, a `size` in bytes and a MIME `type` that can be empty |
| `accept`       | Receiver |                      | The receiver wants the files                                                             |
| `decline`      | Receiver |                      | The receiver does not want the files, and the session ends                               |
| `acknowledge`  | Receiver | `chunks`             | How many chunks it has written, over the whole session                                   |
| `fileSent`     | Sender   | `fileNumber`, `hash` | Every chunk of the file is sent, and this is its SHA-256 as hex                          |
| `fileReceived` | Receiver | `fileNumber`, `hash` | The whole file is written, and this is its SHA-256 as hex                                |
| `done`         | Both     |                      | The sender sends it after the last file. The receiver answers with the same message      |
| `cancel`       | Both     | `reason`             | This side ended the transfer. The `reason` says why                                      |

A side ignores a path or a field that it does not know. A later version can add a path and still work with this version.

The sender sends a folder as one zip file, with the folder's name and `.zip` at the end. The protocol handles it like any other file.

A file name is 1 to 255 bytes of UTF-8. It cannot contain control characters or direction overrides (U+202A to U+202E and U+2066 to U+2069). Both sides check this. A name can still contain a path. The receiver must treat the name as hostile before it creates a file.

## File chunks

The sender splits a file into chunks of 64,000 bytes. The last chunk holds the remaining bytes. If the file is an exact multiple of 64,000 bytes, there is no extra empty chunk. An empty file has one empty last chunk. A full chunk frame is 64,030 bytes.

File numbers start from 0, in the order of the offer. The chunk numbers of each file also start from 0. AES-256-GCM encrypts each chunk:

- The key is `data`.
- The nonce is the 4-byte file number, then the 8-byte chunk number. A session uses each file number only once, because a second use repeats a nonce.
- The AAD is `drop/1/chunk`, then the 13 bytes of the frame between the type byte and the encrypted data.

The receiver knows the size of each file before it starts. It uses the size to calculate how many chunks to expect and the size of each chunk. It accepts only the next chunk of the current file. A moved, swapped, repeated, changed or missing chunk fails. A chunk with the wrong size or the wrong last-chunk byte also fails. Any failure ends the session.

Each side calculates the SHA-256 of the unencrypted file while it sends or receives the chunks.

## Transfer

After `accept`, the sender sends the files one after another. For each file:

1. The sender sends its chunks.
2. The receiver writes each chunk, and sends `acknowledge` after every 8 chunks and after the file's last chunk.
3. The sender sends `fileSent` with the file's hash.
4. The receiver checks that its own hash is the same, keeps the file and sends `fileReceived`. If a check fails, the receiver removes the file.
5. The sender checks the hash in `fileReceived`, then starts the next file.

```mermaid
sequenceDiagram
  participant Sender
  participant Receiver
  Sender->>Receiver: offer
  Receiver->>Sender: accept
  loop Each file
    loop Every 8 chunks, and after the last chunk
      Sender->>Receiver: chunks
      Receiver->>Sender: acknowledge
    end
    Sender->>Receiver: fileSent, with the hash
    Receiver->>Sender: fileReceived, with the hash
  end
  Sender->>Receiver: done
  Receiver->>Sender: done
```

The sender does not wait for each `acknowledge`. It stops when 128 chunks, about 8 MB, have no acknowledgement. A client ends the session if it has more than 192 unread frames. A client that follows the protocol never sends that far ahead.

The key exchange, the choice of path and the offer must finish within 30 seconds of `paired`. If they do not, the session ends. A person can answer the offer later than that. The server still ends the transfer after 15 minutes without data.

While the sender waits for an answer, it ends the session after 60 seconds without a message from the receiver. The receiver must answer when 8 or more chunks have no acknowledgement, and after `fileSent` and `done`. WebSocket pings do not show that a client has stopped, because a browser tab that hangs still answers them.

Once the receiver has every file, a lost connection is not a failure. A side that knows the last file arrived counts the transfer as finished, with or without `done`. A `cancel` still ends it as cancelled.

## Cancellation

Either side can end the session at any time. It sends `cancel` with a reason:

| Reason        | Meaning                                      |
| ------------- | -------------------------------------------- |
| `cancelled`   | A person cancelled                           |
| `stalled`     | The other side stopped answering             |
| `saveFailed`  | The receiver could not write a file          |
| `readFailed`  | The sender could not read a file             |
| `fileChanged` | A file was no longer the size in the offer   |
| `corrupt`     | Something from the other side failed a check |

The side waits at most one second for the message to go out, then closes the connection. During the key exchange there are no keys yet, so the side sends a `cancelled` frame instead. The server can read that frame and can forge one. The server can also drop the connection.

A client reads all the time, also while a person decides, and sees a cancel immediately. If the transfer is cancelled, the receiver removes the file that it was writing. Complete files stay.

## Test vectors

`packages/protocol/src/crypto/fixtures/vectors.json` holds one worked example of the key exchange, the session keys, the control messages and the file chunks. A Python script calculates it and shares no code with the TypeScript. The two must agree on every label and layout. The script also reproduces the first test vector in RFC 9382. To run it, install [uv](https://docs.astral.sh/uv/) and use this command:

```sh
uv run packages/protocol/scripts/generate_vectors.py
```
