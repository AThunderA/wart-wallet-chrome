# WART Wallet for Chrome · Beta 0.2

A community-built Chrome extension for Warthog Legacy mainnet. Click the extension icon to open your wallet in a dedicated tab.

**[Download the extension ZIP](https://github.com/AThunderA/wart-wallet-chrome/releases/download/v0.2.0-beta/Wart-Chrome-Beta-0.2.zip)** · [Release notes](https://github.com/AThunderA/wart-wallet-chrome/releases/tag/v0.2.0-beta) · [Checksums](SHA256SUMS.txt) · [中文说明](README.zh-CN.md)

> [!WARNING]
> This unofficial beta can transfer real WART. Use a disposable account only. Do not import valuable keys. It has not been independently audited, tested in a live Chrome installation or verified end to end on mainnet.

## Install locally

1. Download **Wart-Chrome-Beta-0.2.zip** and compare its SHA-256 with [SHA256SUMS.txt](SHA256SUMS.txt).
2. Extract the ZIP to a folder you can keep. In Chrome 120 or newer, open `chrome://extensions` and enable **Developer mode**.
3. Choose **Load unpacked** and select the folder containing `manifest.json`. Click the WART icon to open the wallet.
4. Create a new test account and use **Manage → Export .wartbackup**. **Verify file** compares the downloaded bytes with your local copy. Test recovery in a separate profile before relying on a backup.

Removing the extension deletes its local storage. Keep the backup and password separate. There is no seed phrase or password reset.

## What you can do

- Create multiple accounts, import a 64-character hexadecimal private key or restore a WRT3 backup from [Android](https://github.com/AThunderA/wart-wallet-android) or [macOS](https://github.com/AThunderA/wart-wallet-macos).
- Receive by address or QR code. Review the recipient, amount, network fee and total before signing locally. Automatic fees above 0.3 WART pause sending.
- Check recent activity and follow a pending transfer to 2/2 confirmations. If submission is uncertain, do not resend or move to another device to retry. After more than 8,300 blocks from the payment pin, use Check expired hold. Both nodes must agree and report no transaction. Independently check the transaction ID and re-enter the password. Clearing a hold never cancels or resends a payment.
- Choose an inactivity timeout of 2, 5 or 15 minutes. Lock each wallet tab when finished. Anyone using an unlocked wallet can confirm a transfer without re-entering the password.

## Privacy and limitations

Encrypted keys are kept in local Chrome storage. Account labels, addresses and pending IDs are visible locally. Unlocked keys enter browser memory. The two public nodes, warthognode.duckdns.org and mainnet.wartnode.com, can see your IP and queried address. Balance and fee checks use both nodes. History uses one node. Confirmation polling requires a visible unlocked tab.

No website injection, DApp connections, biometric verification, QR scanning or transfer limits. Backups do not carry pending holds or device rules.

## Development

With Node 24, run `npm install`, `npx tsc`, `npm run build` and `npm test`. The loadable folder is `extension/`. Offline tests use temporary keys and simulated endpoints. Optional `bash tests/parity.sh` requires adjacent Android-0.13 and mac51 checkouts with their build dependencies.

Report bugs with your browser version and reproduction steps. Never post keys, passwords, backup files or identifying transaction details. See [third-party notices](extension/NOTICES.txt) and the [font license](extension/OFL.txt).
