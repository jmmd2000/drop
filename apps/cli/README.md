# drop

This command sends files between two devices through a [Drop](https://github.com/jmmd2000/drop) server. It encrypts the files from one device to the other. The other device can use this command or a browser.

You need the address of a Drop server, and Node 24 or newer.

## Install

```bash
npm install --global @jamesmddoyle/drop
```

## Sign in

You need the owner's password to make a code. You do not need it to receive files with another person's code.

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

This prints a code for the person who has the files. That person opens the link or runs this command:

```bash
drop send photo.jpg --to 75-rib-security --server drop.example.com
```

`drop --help` lists every option.
