# How encryption works (standard edition)

No custom cryptography. Argon2id (password to key) and XChaCha20-Poly1305 (authenticated encryption), both from maintained RustCrypto crates (`argon2`, `chacha20poly1305`). Code: `src-tauri/src/vault.rs`.

- A random 32-byte **master key** encrypts every file.
- `Data/vault/vault.json` holds the master key twice, each copy encrypted: once under a key derived from your **password** (Argon2id, 64 MiB, 3 passes, 1 lane; parameters are stored in the file so they can be raised later) and once under a random **recovery key** shown once at setup.
- Each file is one blob in `Data/vault/blobs/` containing `nonce || ciphertext`. The file path is inside the ciphertext, so file names and folder structure are not visible on the drive. File sizes and the number of files are visible.
- Any change to a blob is detected (authenticated encryption); a damaged vault reports "damaged" instead of returning wrong data.
- Saving writes a complete new generation to `blobs.tmp/`, flushes it, swaps it in, and keeps the previous generation as `blobs.bak/`. If the drive is pulled mid-save, the previous generation is used on next unlock.

## While unlocked

The files are decrypted into a folder in the **host's temp folder** (`%TEMP%\pocketop-ws-<pid>`), because ordinary programs such as a browser need a real folder. It is deleted when you lock, eject, or close Pocketop. Autosave to the drive runs every 2 minutes.

Honest limits:
- If Pocketop is killed, the PC crashes, or the drive is pulled while unlocked, the decrypted folder may remain in the host's temp folder until deleted. (Pocketop does not delete it automatically at next start, because it may hold unsaved work.)
- Deleting a file on an SSD or flash drive does not guarantee the bytes are gone (wear levelling). Pocketop does not claim secure erase.
- Malware on the host PC can read your files while the workspace is unlocked.
- A forgotten password with no recovery key means the data is gone.
- Not yet reviewed by an independent cryptographer. Treat as a good-faith first version.

## Developer edition

No vault. Files live in `Data/workspace/`, unencrypted. Enable with a file `Shell/edition.txt` containing `developer` (or `POCKETOP_EDITION=developer`).
