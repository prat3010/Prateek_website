import crypto from 'crypto';

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12;
const ENVELOPE_VERSION = 'v1';

/**
 * Resolves the 32-byte AES key from `RAG_KEY_ENCRYPTION_KEY` (base64).
 * Throws instead of falling back to a default, so a missing key can never
 * silently degrade encryption in production.
 */
function getEncryptionKey(): Buffer {
  const configured = process.env.RAG_KEY_ENCRYPTION_KEY?.trim();
  if (!configured) {
    throw new Error('RAG_KEY_ENCRYPTION_KEY is required to encrypt or decrypt RAG workspace keys.');
  }

  const key = Buffer.from(configured, 'base64');
  if (key.length !== 32) {
    throw new Error('RAG_KEY_ENCRYPTION_KEY must be a base64-encoded 32-byte key.');
  }

  return key;
}

/** SHA-256 hex digest used for API key lookups without storing the raw key. */
export function hashSecret(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

/** Encrypts a secret with AES-256-GCM. Returns `v1.<iv>.<tag>.<ciphertext>` (base64). */
export function encryptSecret(plaintext: string): string {
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return [
    ENVELOPE_VERSION,
    iv.toString('base64'),
    authTag.toString('base64'),
    ciphertext.toString('base64'),
  ].join('.');
}

/** Decrypts an envelope produced by {@link encryptSecret}. Throws on tampering or a wrong key. */
export function decryptSecret(envelope: string): string {
  const key = getEncryptionKey();
  const [version, ivB64, authTagB64, ciphertextB64] = envelope.split('.');
  if (version !== ENVELOPE_VERSION || !ivB64 || !authTagB64 || !ciphertextB64) {
    throw new Error('Unsupported secret envelope format.');
  }

  const decipher = crypto.createDecipheriv(ALGORITHM, key, Buffer.from(ivB64, 'base64'));
  decipher.setAuthTag(Buffer.from(authTagB64, 'base64'));
  const plaintext = Buffer.concat([
    decipher.update(Buffer.from(ciphertextB64, 'base64')),
    decipher.final(),
  ]);

  return plaintext.toString('utf8');
}
