import { describe, expect, it, vi } from 'vitest';

vi.mock('../database/schema/index.js', () => ({
  profiles: { id: 'id', sherpa_id: 'sherpa_id' },
}));

import { readSherpaId, syncSherpaIdFromAccount } from './sherpaIdSync.js';

function idToken(claims: Record<string, unknown>): string {
  const enc = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
  return `${enc({ alg: 'RS256', typ: 'JWT' })}.${enc({ sub: 'kc-user', ...claims })}.sig`;
}

describe('readSherpaId', () => {
  it('liest uidnumber als Zahl oder Text', () => {
    expect(readSherpaId(idToken({ uidnumber: 123456 }))).toBe('123456');
    expect(readSherpaId(idToken({ uidnumber: ' 123456 ' }))).toBe('123456');
  });

  it('nimmt aus einer Liste nur einen eindeutigen Wert', () => {
    expect(readSherpaId(idToken({ uidnumber: ['42'] }))).toBe('42');
    expect(readSherpaId(idToken({ uidnumber: ['42', '43'] }))).toBeNull();
  });

  it('gibt null ohne Claim, bei Müll und ohne Token', () => {
    expect(readSherpaId(idToken({}))).toBeNull();
    expect(readSherpaId(idToken({ uidnumber: '' }))).toBeNull();
    expect(readSherpaId(idToken({ uidnumber: 'a b' }))).toBeNull();
    expect(readSherpaId(idToken({ uidnumber: 1.5 }))).toBeNull();
    expect(readSherpaId('kein.jwt')).toBeNull();
    expect(readSherpaId(null)).toBeNull();
  });
});

function fakeDb(current: string | null) {
  const set = vi.fn(() => ({ where: vi.fn(() => Promise.resolve()) }));
  const db = {
    select: vi.fn(() => ({
      from: () => ({ where: () => ({ limit: () => Promise.resolve([{ sherpaId: current }]) }) }),
    })),
    update: vi.fn(() => ({ set })),
  };
  return { db, set };
}

describe('syncSherpaIdFromAccount', () => {
  const token = idToken({ uidnumber: 777 });

  it('schreibt die Sherpa-ID bei einem Grünes-Netz-Login', async () => {
    const { db, set } = fakeDb(null);
    await syncSherpaIdFromAccount(db as never, 'u1', 'keycloak-gruenes-netz', token);
    expect(set).toHaveBeenCalledWith({ sherpa_id: '777' });
  });

  it('lässt andere Provider, fehlende Claims und gleiche Werte in Ruhe', async () => {
    for (const [providerId, tok, current] of [
      ['keycloak-gruene-at', token, null],
      ['keycloak-gruenes-netz', idToken({}), '777'],
      ['keycloak-gruenes-netz', token, '777'],
    ] as const) {
      const { db } = fakeDb(current);
      await syncSherpaIdFromAccount(db as never, 'u1', providerId, tok);
      expect(db.update).not.toHaveBeenCalled();
    }
  });
});
