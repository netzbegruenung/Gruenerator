import { randomUUID } from 'node:crypto';

import { afterEach, describe, expect, it } from 'vitest';

process.env.SESSION_SECRET = 'test-session-secret';
delete process.env.CREDENTIAL_ENCRYPTION_KEY;

const { env } = await import('../../config/env.js');
const { decryptCredential, encryptCredential, hasDedicatedCredentialKey } =
  await import('./encryption.js');

const DEDICATED = 'ab'.repeat(32);
// Erzeugt statt ausgeschrieben: ein Literal hielte der Secret-Scanner für echt.
const TOKEN = randomUUID();

afterEach(() => {
  env.CREDENTIAL_ENCRYPTION_KEY = undefined;
});

describe('credential encryption', () => {
  it('keeps values written under the derived key readable after the dedicated key is set', () => {
    expect(hasDedicatedCredentialKey()).toBe(false);
    const old = encryptCredential(TOKEN);

    env.CREDENTIAL_ENCRYPTION_KEY = DEDICATED;
    expect(hasDedicatedCredentialKey()).toBe(true);
    expect(decryptCredential(old)).toBe(TOKEN);
  });

  it('encrypts new values with the dedicated key once it is set', () => {
    env.CREDENTIAL_ENCRYPTION_KEY = DEDICATED;
    const fresh = encryptCredential(TOKEN);
    expect(decryptCredential(fresh)).toBe(TOKEN);

    // Ohne den Schlüssel liest nur noch der abgeleitete — und der passt nicht.
    env.CREDENTIAL_ENCRYPTION_KEY = undefined;
    expect(() => decryptCredential(fresh)).toThrow();
  });

  it('still fails on a damaged value instead of returning garbage', () => {
    env.CREDENTIAL_ENCRYPTION_KEY = DEDICATED;
    const damaged = encryptCredential(TOKEN).slice(0, -8) + 'AAAAAAA=';
    expect(() => decryptCredential(damaged)).toThrow();
  });

  it('ignores a CREDENTIAL_ENCRYPTION_KEY that is not 64 hex characters', () => {
    env.CREDENTIAL_ENCRYPTION_KEY = 'zz'.repeat(32);
    expect(hasDedicatedCredentialKey()).toBe(false);
  });
});
