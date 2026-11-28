import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { getAuthSecret } from './auth-secret';

const PREFIX = 'alaya-totp:v1:';
const PURPOSE = 'alaya-totp';

function key(): Buffer {
  return createHash('sha256').update(`${PURPOSE}:${getAuthSecret()}`).digest();
}

/** Encrypt a TOTP seed with AES-256-GCM and a purpose-specific AUTH_SECRET key. */
export function encryptTotpSecret(plain: string): string {
  if (!plain) throw new Error('Cannot encrypt an empty TOTP secret.');
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key(), iv);
  const ciphertext = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return PREFIX + Buffer.concat([iv, tag, ciphertext]).toString('base64');
}

export interface ReadTotpSecret {
  secret: string;
  legacyPlaintext: boolean;
}

/**
 * Read current ciphertext or a legacy plaintext seed created by older builds.
 * Callers should re-encrypt a legacy value only after a successful TOTP check,
 * so a bad AUTH_SECRET never overwrites the only usable seed.
 */
export function readTotpSecret(stored: string): ReadTotpSecret {
  if (!stored.startsWith(PREFIX)) return { secret: stored, legacyPlaintext: true };

  const raw = Buffer.from(stored.slice(PREFIX.length), 'base64');
  if (raw.length < 29) throw new Error('Stored TOTP secret is malformed.');
  const iv = raw.subarray(0, 12);
  const tag = raw.subarray(12, 28);
  const ciphertext = raw.subarray(28);
  const decipher = createDecipheriv('aes-256-gcm', key(), iv);
  decipher.setAuthTag(tag);
  return {
    secret: Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8'),
    legacyPlaintext: false,
  };
}

export function isEncryptedTotpSecret(stored: string): boolean {
  return stored.startsWith(PREFIX);
}
