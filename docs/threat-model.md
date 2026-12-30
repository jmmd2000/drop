# Threat model

This page says what Drop protects, who from, and where that ends. Nobody has audited any of it.

## Who is involved

- **The owner** runs the server and has its password.
- **A guest** has an invite from the owner, and can start sends with it.
- **The other person** has a code. They need no account.
- **The server** passes data between two devices. It can be run by someone dishonest, or be broken into.
- **The network** is everything between a device and the server.

## What is protected

| What                                         | Who from                                | How                                                                                                       |
| -------------------------------------------- | --------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| What is in the files, and their names        | The server and the network              | Each transfer has a new key that only the two devices have. Files are encrypted with AES-256-GCM          |
| That the files arrive as they were sent      | The server and the network              | Each piece has its place built into its encryption. A changed, moved or missing piece ends the transfer   |
| That the other device is the right one       | Anyone without the code                 | The devices prove to each other that they have the same code                                              |
| A code, from guessing                        | Anyone, the server too                  | A room can be joined once, so each code gives one guess in about 4.2 million. A wrong guess ends the code |
| Starting transfers on the server             | Strangers                               | Only the owner and guests can make a code                                                                 |
| The owner's password                         | Guessing                                | Five wrong tries lock that address out for 15 minutes                                                     |
| The server's time, memory and data allowance | Strangers, and guests who take too much | [Limits](operations.md#limits) on connections, codes, joins, speed, size and daily use                    |
| Files on the receiver's computer             | A sender with bad intentions            | A file never replaces another one, and its name can't point outside the folder                            |

## What isn't protected

**A dishonest server can change the website.** The page that encrypts your files comes from the server. Whoever runs it, or breaks into it, can serve a page that keeps a copy. The command line tool doesn't have this problem, because it doesn't come from the server.

**A code is as private as the place you share it.** Whoever uses it first gets the files. If that is the wrong person, the right one finds that the code no longer works.

**The server sees that a transfer happened.** It sees both addresses, the time, the room number and how much data moved. It also learns how the transfer ended, and from an invite it knows which guest made the code. It keeps only [daily totals](operations.md#what-is-stored), but someone who controls it could record the rest.

**Your devices are trusted.** Drop can't help when one of them has bad software on it. A sign-in on the command line is a file that anyone who can read your files can use.

**The files themselves aren't checked.** Someone you accept files from can send you something harmful.

**Received files stay in the browser for a while.** They are in storage that only the site can read, until a new transfer starts or Drop is opened again after its tab was closed. They are deleted like any other file, so they aren't wiped from the disk.

**The owner's password is in `.env` as plain text.** Anyone who can read that file has it.

**Someone can always stop a transfer.** The server or the network can drop the connection. A stranger who guesses a room number can use a code up, though they get nothing from it.

## Choices behind the design

**Two words are enough.** A short code would be weak as a password for a file, because an attacker could try every one on their own computer. SPAKE2 ([RFC 9382](https://www.rfc-editor.org/rfc/rfc9382)) avoids that. Nothing that crosses the network lets anyone test a guess, so each guess needs a live attempt, and a code allows only one.

**The words never reach the server.** In a link they come after the `#`, and a browser doesn't send that part. The page removes them from the address bar at once.

**The website runs only its own code.** Its security policy blocks scripts, styles and connections from anywhere else.

**Logs hold no addresses.** The server logs events and error codes. A reverse proxy in front of it keeps its own logs, and those usually do have addresses.
