import { randomUUID } from 'node:crypto';

import { describe, expect, it } from 'vitest';

// Erzeugt statt ausgeschrieben: ein Passwort-Literal im Test hält der
// Secret-Scanner für ein echtes Geheimnis.
const SECRET = randomUUID();

// Echter Schlüssel statt Attrappe; `config/env.js` liest ihn beim Import unten.
process.env.CREDENTIAL_ENCRYPTION_KEY = 'cd'.repeat(32);

const { decodeShareLinks, encodeShareLinks, hasPlaintextEntries, toPublicShareLink } =
  await import('./linkCodec.js');
const { env } = await import('../../../config/env.js');

const LINK = {
  id: 'l1',
  share_link: 'https://w.example/s/Tok123',
  label: 'Vorstand',
  base_url: 'https://w.example',
  share_token: 'Tok123',
  password: SECRET,
  is_active: true,
  mcp_enabled: true,
  write_enabled: true,
  created_at: '2026-12-01T00:00:00.000Z',
};

describe('linkCodec', () => {
  it('round-trips a link through the stored form', () => {
    const stored = encodeShareLinks([LINK]);
    expect(hasPlaintextEntries(stored)).toBe(false);
    expect(decodeShareLinks(stored)).toEqual([LINK]);
  });

  it('keeps MCP closed for entries written before the switch existed', () => {
    const { mcp_enabled: _, ...old } = { ...LINK, password: null };
    expect(decodeShareLinks([old])[0]?.mcp_enabled).toBe(false);
  });

  it('keeps writing closed for entries written before the switch existed', () => {
    const { write_enabled: _, ...old } = { ...LINK, password: null };
    expect(decodeShareLinks([old])[0]?.write_enabled).toBe(false);
  });

  it('recognises entries that still hold plain text', () => {
    expect(hasPlaintextEntries([{ id: 'a', share_link: 'https://w.example/s/X' }])).toBe(true);
    expect(hasPlaintextEntries([])).toBe(false);
    expect(hasPlaintextEntries(null)).toBe(false);
  });

  it('gives responses no password, only whether there is one', () => {
    const shown = toPublicShareLink(LINK);
    expect(shown).not.toHaveProperty('password');
    expect(shown.has_password).toBe(true);
    expect(JSON.stringify(shown)).not.toContain(SECRET);
    expect(toPublicShareLink({ ...LINK, password: null }).has_password).toBe(false);
  });

  it('writes plain text without a dedicated key, and encrypts once the key is there', () => {
    // Der SESSION_SECRET-Rückfall verschlüsselt auch ohne Schlüssel — das
    // würde jeden Link unlesbar machen, sobald der echte Schlüssel kommt.
    const key = env.CREDENTIAL_ENCRYPTION_KEY;
    env.CREDENTIAL_ENCRYPTION_KEY = undefined;
    try {
      const stored = encodeShareLinks([LINK]);
      expect(hasPlaintextEntries(stored)).toBe(true);
      expect(stored[0]).not.toHaveProperty('share_link_enc');
      expect(decodeShareLinks(stored)).toEqual([LINK]);
    } finally {
      env.CREDENTIAL_ENCRYPTION_KEY = key;
    }

    const reencrypted = encodeShareLinks(decodeShareLinks(encodeShareLinks([LINK])));
    expect(hasPlaintextEntries(reencrypted)).toBe(false);
    expect(decodeShareLinks(reencrypted)).toEqual([LINK]);
  });
});
