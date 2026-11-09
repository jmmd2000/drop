# Protocol

## Codes

A code looks like `75-rib-security`. It has three parts, joined by hyphens.

- **Room number** (`75`): a room from 1 to 999, then a check digit. It is public.
- **Two words** (`rib-security`): picked at random from the 2,048-word [BIP-39 English list](https://github.com/bitcoin/bips/blob/master/bip-0039/english.txt). They are the secret part of the code. Every word is equally likely, so two words give about 4.2 million pairs, or 22 bits.

The check digit is a [Luhn digit](https://en.wikipedia.org/wiki/Luhn_algorithm). It catches any single wrong digit and most swaps of two neighbouring digits. It does not catch a missing digit, and it adds no secret.

A client accepts a code in any letter case, with spaces or hyphens between the parts, and turns it into the normal form: lower case, joined by hyphens. It refuses a code with a wrong check digit or a word that is not in the list before it sends anything.
