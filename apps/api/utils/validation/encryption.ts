import * as crypto from 'crypto';

import { env } from '../../config/env.js';

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 16;
const AUTH_TAG_LENGTH = 16;

/**
 * Two keys, on purpose. Without `CREDENTIAL_ENCRYPTION_KEY` the key is derived
 * from `SESSION_SECRET`, and everything stored in prod so far (MCP tokens and
 * OAuth secrets, Canva connections) was encrypted that way. Setting the
 * dedicated key must not make those unreadable: new values are encrypted with
 * the dedicated key, and decryption falls back to the derived key. An old
 * value moves to the dedicated key whenever its owner writes it again.
 */
let cachedDerivedKey: { secret: string; key: Buffer } | null = null;

function dedicatedKey(): Buffer | null {
  const keyHex = env.CREDENTIAL_ENCRYPTION_KEY;
  return typeof keyHex === 'string' && /^[0-9a-f]{64}$/i.test(keyHex)
    ? Buffer.from(keyHex, 'hex')
    : null;
}

function derivedKey(): Buffer | null {
  const secret = env.SESSION_SECRET;
  if (!secret) return null;
  if (cachedDerivedKey?.secret !== secret) {
    // PBKDF2 with 100k iterations is CPU-intensive — cache the result
    cachedDerivedKey = {
      secret,
      key: crypto.pbkdf2Sync(secret, 'gruenerator-credential-encryption', 100000, 32, 'sha256'),
    };
  }
  return cachedDerivedKey.key;
}

function getEncryptionKey(): Buffer {
  const key = dedicatedKey() ?? derivedKey();
  if (!key) {
    throw new Error('CREDENTIAL_ENCRYPTION_KEY or SESSION_SECRET must be set');
  }
  return key;
}

/**
 * Whether a dedicated `CREDENTIAL_ENCRYPTION_KEY` is configured. Features that
 * start encrypting data that so far lay in plain text (Wolke share links) wait
 * for it, so nothing new gets written under the derived key.
 */
export function hasDedicatedCredentialKey(): boolean {
  return dedicatedKey() !== null;
}

export function encryptCredential(plaintext: string): string {
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv, { authTagLength: AUTH_TAG_LENGTH });

  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();

  const payload = JSON.stringify({
    iv: iv.toString('hex'),
    tag: authTag.toString('hex'),
    ct: encrypted.toString('hex'),
  });

  return Buffer.from(payload).toString('base64');
}

function decryptWith(key: Buffer, encrypted: string): string {
  const payload = JSON.parse(Buffer.from(encrypted, 'base64').toString('utf8')) as {
    iv: string;
    tag: string;
    ct: string;
  };

  const iv = Buffer.from(payload.iv, 'hex');
  const authTag = Buffer.from(payload.tag, 'hex');
  const ciphertext = Buffer.from(payload.ct, 'hex');

  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv, { authTagLength: AUTH_TAG_LENGTH });
  decipher.setAuthTag(authTag);

  const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return decrypted.toString('utf8');
}

export function decryptCredential(encrypted: string): string {
  const primary = getEncryptionKey();
  try {
    return decryptWith(primary, encrypted);
  } catch (error) {
    // Written before the dedicated key existed (see the comment at the top).
    const fallback = dedicatedKey() ? derivedKey() : null;
    if (!fallback) throw error;
    return decryptWith(fallback, encrypted);
  }
}

export default {
  encryptCredential,
  decryptCredential,
};
