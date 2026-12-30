# Threat model

This page lists what Drop protects and what it does not protect. Nobody has audited Drop.

## Roles

- The owner runs the server and has its password.
- A guest has an invite from the owner and can start sends with it.
- The other person has a code. They need no account.
- The server passes data between two devices. The person who runs it can be dishonest, or an attacker can break into it.
- The network is everything between a device and the server.

```mermaid
flowchart LR
  subgraph Can read the files
    Sender["Sending device"]
    Receiver["Receiving device"]
  end
  subgraph Cannot read the files
    Server["Server<br>sees addresses, times,<br>and the number and sizes of files"]
  end
  Sender -->|encrypted chunks| Server
  Server -->|encrypted chunks| Receiver
  Sender -.->|code, outside Drop| Receiver
```

## Protected

| Item                                         | Threat                                 | Protection                                                                                                     |
| -------------------------------------------- | -------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| The content of the files, and their names    | The server and the network             | Each transfer has a new key that only the two devices have. AES-256-GCM encrypts the files                     |
| The files, against changes on the way        | The server and the network             | The encryption of each chunk includes its position. A changed, moved or missing chunk ends the transfer        |
| The identity of the other device             | Anyone without the code                | The devices prove to each other that they have the same code                                                   |
| A code, against guesses                      | Anyone, including the server           | A room can be joined once. Each code gives one guess in about 4.2 million. A wrong guess ends the code         |
| The start of transfers on the server         | Strangers                              | Only the owner and guests can make a code                                                                      |
| The owner's password                         | Guesses                                | After five wrong tries in 15 minutes, the server refuses more tries from that address until the 15 minutes end |
| The server's time, memory and data allowance | Strangers, and guests who use too much | [Limits](operations.md#limits) on connections, codes, joins, speed, size and daily use                         |
| Files on the receiver's computer             | A malicious sender                     | A received file never replaces another file, and its name cannot point outside the folder                      |

## Not protected

### Dishonest server

The page that encrypts your files comes from the server. A person who runs the server, or breaks into it, can serve a page that keeps a copy. The command line tool does not come from the server and does not have this problem.

### Shared codes

Anyone who sees a code can use it. The first person who uses it gets the files. If that is the wrong person, the right person finds that the code no longer works.

### Transfer details

The server sees both addresses, the time, the room number and how much data moved. It also sees the number of files and their sizes. It learns how the transfer ended. If a guest made the code, it knows which guest. The server stores only [daily totals](operations.md#what-is-stored) and the number of sends that each invite has used. A person who controls the server can record the other details.

### Your devices

Drop cannot protect you if one of your devices has malicious software. The command line tool stores its sign-in in a file. Anyone who can read your files can use that sign-in.

### Harmful files

Drop does not check what is in the files. A person you accept files from can send you something harmful.

### Received files in the browser

The browser keeps received files in storage that only the site can read. They stay there until a new transfer starts, or until you open Drop again after you close its tab. Drop deletes them in the usual way and does not wipe them from the disk.

### The owner's password

The password is in `.env` as plain text. Anyone who can read that file has the password.

### Stopped transfers

The server or the network can drop the connection. A stranger who guesses a room number can use up its code. The stranger gets no files unless they also guess the words.

## Design

### Two-word codes

Two words are a weak password for a file, because an attacker can try every pair on their own computer. SPAKE2 ([RFC 9382](https://www.rfc-editor.org/rfc/rfc9382)) is a key exchange that prevents this. Data that crosses the network does not let anyone test a guess. Each guess needs a live attempt, and a code allows only one attempt.

### Words in a link

The server never gets the words. In a link, they come after the `#`, and a browser does not send that part. The page immediately removes them from the address bar.

### Content security policy

The website runs only its own code. Its security policy blocks scripts, styles and connections from any other source.

### Logs

The server logs events and error codes, but no addresses. If a request fails because of a fault in the server, the log also contains the full error. A reverse proxy in front of the server keeps its own logs, and those logs usually contain addresses.
