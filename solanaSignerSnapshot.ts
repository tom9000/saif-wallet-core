// Minimal, self-contained snapshot of the Solana signing bridge used in production.
// This mirrors the WASM signing path without pulling in UI, API routes, or MPC glue.
// Safe to publish for external review without changing runtime behavior.

import { getWalletManager } from '@/lib/wasm/managers/walletManager';

type SignWithMnemonicParams = {
  mnemonic: string;
  serializedMessage: Uint8Array; // typically Transaction.serializeMessage()
  accountIndex?: number;
};

type SignWithEncryptedParams = {
  encryptedSeed: string;
  password: string;
  serializedMessage: Uint8Array; // typically Transaction.serializeMessage()
  accountIndex?: number;
};

export async function signMessageWithMnemonic({
  mnemonic,
  serializedMessage,
  accountIndex = 0
}: SignWithMnemonicParams): Promise<{ signature: Uint8Array; publicKey: string }> {
  const walletManager = getWalletManager();
  const publicKey = await walletManager.fromSeedPhrase(mnemonic, accountIndex);
  const signature = await walletManager.sign_message(serializedMessage);
  return { signature, publicKey };
}

export async function signMessageWithEncryptedSeed({
  encryptedSeed,
  password,
  serializedMessage,
  accountIndex = 0
}: SignWithEncryptedParams): Promise<{ signature: Uint8Array; publicKey: string }> {
  const walletManager = getWalletManager();
  const publicKey = await walletManager.fromEncryptedSeedPhrase(encryptedSeed, password, accountIndex);
  const signature = await walletManager.sign_message(serializedMessage);
  return { signature, publicKey };
}
