# drop

Sends files between two devices through a [Drop](https://github.com/jmmd2000/drop) server, encrypted from one device to the other. The other device can use this command or a browser.

You need the address of a Drop server, and Node 24 or newer.

## Install

```bash
npm install --global @jamesmddoyle/drop
```

## Sign in

Making a code needs the owner's password. Receiving with someone else's code doesn't.

```bash
drop login --server drop.example.com
```

## Send

```bash
drop send photo.jpg notes.txt
drop send holiday-photos
```

This prints a code, a link and a QR code. A folder goes as one zip.

## Receive

```bash
drop receive 75-rib-security --server drop.example.com
```

## Ask for files

```bash
drop request
```

This prints a code for the person who has the files. They open the link, or run:

```bash
drop send photo.jpg --to 75-rib-security --server drop.example.com
```

`drop --help` lists every option.
