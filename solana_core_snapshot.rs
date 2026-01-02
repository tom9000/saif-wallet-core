//! Self-contained snapshot of the Solana signing core for external review.
//! This file does not change runtime behavior; it mirrors the derivation/signing path
//! used by the wallet so it can be published separately without pulling the full codebase.

use bip39::Mnemonic;
use ed25519_dalek::{Signer, SigningKey, VerifyingKey};
use slip10::{derive_key_from_path, Curve};
use std::str::FromStr;

// BIP44 path used by the wallet: m/44'/501'/account_index'/0'
const SOLANA_DERIVATION_PATH_PREFIX: &str = "m/44'/501'/";

/// Derive the Solana keypair from a mnemonic + optional passphrase.
/// Returns (base58 public key, signing key).
pub fn derive_solana_keypair(
    mnemonic: &Mnemonic,
    account_index: u32,
    passphrase: &str,
) -> Result<(String, SigningKey), String> {
    let seed = mnemonic.to_seed(passphrase);
    let derivation_path = format!("{SOLANA_DERIVATION_PATH_PREFIX}{account_index}'/0'");
    let path = slip10::BIP32Path::from_str(&derivation_path)
        .map_err(|e| format!("Invalid Solana derivation path: {:?}", e))?;

    let derived = derive_key_from_path(&seed, Curve::Ed25519, &path)
        .map_err(|e| format!("Solana key derivation failed: {:?}", e))?;

    let signing_key = SigningKey::from_bytes(&derived.key);
    let verifying_key = VerifyingKey::from(&signing_key);
    let public_key_base58 = bs58::encode(verifying_key.as_bytes()).into_string();

    Ok((public_key_base58, signing_key))
}

/// Sign an arbitrary message with a Solana key derived from the mnemonic.
/// This mirrors the WASM path used in production (signing the serialized message bytes).
pub fn sign_message_from_seed_phrase(
    mnemonic_phrase: &str,
    account_index: u32,
    passphrase: &str,
    message: &[u8],
) -> Result<(String, Vec<u8>), String> {
    let mnemonic = Mnemonic::parse(mnemonic_phrase)
        .map_err(|e| format!("Invalid mnemonic: {:?}", e))?;
    let (public_key, signing_key) = derive_solana_keypair(&mnemonic, account_index, passphrase)?;
    let signature = signing_key.sign(message);
    Ok((public_key, signature.to_bytes().to_vec()))
}

/// Lightweight, self-contained signer struct mirroring the production WASM `WalletManager`
/// behavior for Solana: hold an in-memory key and sign messages.
pub struct SnapshotWallet {
    signing_key: SigningKey,
    public_key_base58: String,
}

impl SnapshotWallet {
    /// Create a wallet from a BIP39 mnemonic (and optional passphrase) at the given account index.
    pub fn from_mnemonic(
        mnemonic_phrase: &str,
        account_index: u32,
        passphrase: &str,
    ) -> Result<Self, String> {
        let mnemonic = Mnemonic::parse(mnemonic_phrase)
            .map_err(|e| format!("Invalid mnemonic: {:?}", e))?;
        let (public_key_base58, signing_key) =
            derive_solana_keypair(&mnemonic, account_index, passphrase)?;
        Ok(SnapshotWallet {
            signing_key,
            public_key_base58,
        })
    }

    /// Return the base58-encoded public key.
    pub fn public_key(&self) -> &str {
        &self.public_key_base58
    }

    /// Sign an arbitrary message (typically a serialized transaction message).
    pub fn sign_message(&self, message: &[u8]) -> Vec<u8> {
        self.signing_key.sign(message).to_bytes().to_vec()
    }
}
