# Changelog

## [1.3.0] - 2026-12-30

### Added

- Received files stay on the page while more files arrive, until you clear them. After a transfer breaks, you can type a new code under the files that arrived.
- After a transfer breaks, one press makes a code for only the files that did not arrive. A file that cannot be read is named, and the others go without it.
- A phone that scanned a code keeps its files after a break. It can send the missing ones to a new code from the other device.
- Files that you saved can be cleared to make space for new ones.
- The browser asks before you close a page that has files you did not save.

### Changed

- A transfer counts as finished when the connection breaks after the last file has arrived.
- A code link opens on a page where the last transfer has ended.

### Fixed

- In Safari, a cancel at the moment that the page connects no longer leaves it on "Connecting".
- A file that has arrived stays when the connection drops, or when the receiver cancels, just before the sender hears about it. The browser deleted it and still showed a Save button.

## [1.0.1] - 2026-12-30

### Changed

- The start page and the transfer screens fit on a phone without scrolling. More of a long list of files shows.

### Fixed

- Stats no longer draws an empty chart when no data was sent.

## [1.0.0] - 2026-12-30

The first public release.

### Added

- Send files or a folder from a browser or a terminal to another device. Share a short code, a link or a QR code.
- Ask for files with a code. The person who sends them does not need to sign in.
- Encryption from one device to the other. The server cannot read the files or their names, and it never gets the key.
- A server in one container, with one owner who signs in. The owner can invite other people and set limits on speed, size and daily use.
- A settings page for invites, limits, sign-ins and daily totals. It has no record of any single transfer.
- An Android app that takes files from the share menu.
- The `drop` command for the terminal.

[1.3.0]: https://github.com/jmmd2000/drop/compare/v1.0.1...v1.3.0
[1.0.1]: https://github.com/jmmd2000/drop/compare/v1.0.0...v1.0.1
[1.0.0]: https://github.com/jmmd2000/drop/releases/tag/v1.0.0
