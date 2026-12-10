import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { decryptSecret, encryptSecret, hashSecret } from '@/lib/secretBox';

const TEST_KEY = Buffer.alloc(32, 9).toString('base64');
const originalKey = process.env.RAG_KEY_ENCRYPTION_KEY;

beforeEach(() => {
  process.env.RAG_KEY_ENCRYPTION_KEY = TEST_KEY;
});

afterAll(() => {
  if (originalKey === undefined) {
    delete process.env.RAG_KEY_ENCRYPTION_KEY;
  } else {
    process.env.RAG_KEY_ENCRYPTION_KEY = originalKey;
  }
});

describe('secretBox', () => {
  it('round-trips a secret through AES-256-GCM', () => {
    const envelope = encryptSecret('ret_live_example_key');
    expect(envelope).not.toContain('ret_live_example_key');
    expect(envelope.startsWith('v1.')).toBe(true);
    expect(decryptSecret(envelope)).toBe('ret_live_example_key');
  });

  it('uses a fresh IV per encryption', () => {
    expect(encryptSecret('same-value')).not.toBe(encryptSecret('same-value'));
  });

  it('rejects tampered ciphertext', () => {
    const envelope = encryptSecret('ret_live_example_key');
    const parts = envelope.split('.');
    const ciphertext = Buffer.from(parts[3], 'base64');
    ciphertext[0] ^= 0xff;
    const tampered = [parts[0], parts[1], parts[2], ciphertext.toString('base64')].join('.');
    expect(() => decryptSecret(tampered)).toThrow();
  });

  it('throws when RAG_KEY_ENCRYPTION_KEY is missing', () => {
    delete process.env.RAG_KEY_ENCRYPTION_KEY;
    expect(() => encryptSecret('value')).toThrow(/RAG_KEY_ENCRYPTION_KEY/);
  });

  it('throws when RAG_KEY_ENCRYPTION_KEY is not 32 bytes', () => {
    process.env.RAG_KEY_ENCRYPTION_KEY = Buffer.alloc(16, 1).toString('base64');
    expect(() => encryptSecret('value')).toThrow(/32-byte/);
  });

  it('hashes deterministically with SHA-256 hex', () => {
    expect(hashSecret('ret_live_example_key')).toBe(hashSecret('ret_live_example_key'));
    expect(hashSecret('ret_live_example_key')).toMatch(/^[0-9a-f]{64}$/);
    expect(hashSecret('a')).not.toBe(hashSecret('b'));
  });
});
