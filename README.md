SAIF API Wallet - Security Review Bundle
====================

This folder collects security-relevant code for external review:

- Crypto operations (Solana signing/derivation)
  - `solana_core_snapshot.rs` — self-contained Solana key derivation + message signing (BIP44 m/44'/501'/…).
  - `keys.rs` — production Solana derivation helper.
  - `solanaSignerSnapshot.ts` — minimal TS bridge to the WASM signer for signing serialized transaction messages (mnemonic or encrypted seed).

- Internal encryption
  - `apiKeySecuritySnapshot.ts` — shows the two-layer API key protection: server-side AES-256-GCM with PBKDF2-derived key + optional user/passphrase wrap.

- Usage overview
  - `api.md` — high-level flow/usage notes for using the crypto wallet via API access control.

