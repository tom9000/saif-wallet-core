// Self-contained snapshot of the API key protection flow for external review.
// Mirrors the two-layer protection in production:
//  1) Server-side encryption with a master secret (AES-256-GCM, PBKDF2-derived key + per-key salt/iv).
//  2) Optional user/passphrase wrap (client-facing suffix protection) using AES-256-GCM with PBKDF2.

import crypto from 'crypto';

const DEFAULT_PBKDF2_ITERATIONS = 100_000;
const KEY_LENGTH = 32;

export type ServerEncryptedPayload = {
  ciphertext: string; // base64
  iv: string; // base64
  authTag: string; // base64
  salt: string; // hex
};

export function encryptWithServerSecret(rawPrivateKey: string, serverSecret: string): ServerEncryptedPayload {
  const salt = crypto.randomBytes(16).toString('hex');
  const key = crypto.pbkdf2Sync(serverSecret, salt, DEFAULT_PBKDF2_ITERATIONS, KEY_LENGTH, 'sha256');
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from('safu-server-signing'));
  const ciphertext = Buffer.concat([cipher.update(rawPrivateKey, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return {
    ciphertext: ciphertext.toString('base64'),
    iv: iv.toString('base64'),
    authTag: authTag.toString('base64'),
    salt
  };
}

export function decryptWithServerSecret(payload: ServerEncryptedPayload, serverSecret: string): string {
  const key = crypto.pbkdf2Sync(serverSecret, payload.salt, DEFAULT_PBKDF2_ITERATIONS, KEY_LENGTH, 'sha256');
  const decipher = crypto.createDecipheriv(
    'aes-256-gcm',
    key,
    Buffer.from(payload.iv, 'base64')
  );
  decipher.setAAD(Buffer.from('safu-server-signing'));
  decipher.setAuthTag(Buffer.from(payload.authTag, 'base64'));
  const plaintext = Buffer.concat([
    decipher.update(Buffer.from(payload.ciphertext, 'base64')),
    decipher.final()
  ]);
  return plaintext.toString('utf8');
}

export type PassphraseWrapped = {
  ciphertext: string; // base64 (ciphertext + authTag)
  params: string; // JSON string with iv + salt
};

export function wrapWithPassphrase(plaintext: string, passphrase: string): PassphraseWrapped {
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const key = crypto.pbkdf2Sync(passphrase, salt, 100_000, KEY_LENGTH, 'sha256');
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  const blob = Buffer.concat([ciphertext, authTag]);
  return {
    ciphertext: blob.toString('base64'),
    params: JSON.stringify({ iv: iv.toString('base64'), salt: salt.toString('base64') })
  };
}

export function unwrapWithPassphrase(wrapped: PassphraseWrapped, passphrase: string): string {
  const parsed = JSON.parse(wrapped.params) as { iv: string; salt: string };
  const key = crypto.pbkdf2Sync(passphrase, Buffer.from(parsed.salt, 'base64'), 100_000, KEY_LENGTH, 'sha256');
  const data = Buffer.from(wrapped.ciphertext, 'base64');
  const authTag = data.slice(data.length - 16);
  const ct = data.slice(0, data.length - 16);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(parsed.iv, 'base64'));
  decipher.setAuthTag(authTag);
  const plaintext = Buffer.concat([decipher.update(ct), decipher.final()]);
  return plaintext.toString('utf8');
}
