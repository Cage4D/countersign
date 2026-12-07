# KeyCardUnlockDialog

The passphrase sheet shown before every PQ signature: it names the action, shows the key's fingerprint, then decrypts in memory, signs and zeroes the buffer.

## Rules
- Title "Unlock your key card"; the body names exactly what will be signed.
- Wrong passphrase: inline error under the field, focus stays in the field. No toast.
- "Keep unlocked for 5 min" is off by default.
- While decrypting and signing (scrypt N=2¹⁷ runs in a worker), the primary goes busy: "Unlocking…" then "Signing…".
- Escape and Cancel close it; focus returns to the button that opened it.
