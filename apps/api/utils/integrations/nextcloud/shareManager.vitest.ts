/**
 * #3037: die Share-Links liegen als JSONB-Array in einer Profilspalte, jede
 * Änderung ist ein Lesen-Ändern-Schreiben über das ganze Array.
 *
 * Was diese Attrappe zeigen kann und was nicht: dass Lesen und Schreiben in
 * DERSELBEN Transaktion liegen und das SELECT `FOR UPDATE` trägt, ist hier
 * prüfbar. Ob Postgres daraufhin wirklich serialisiert, ist Postgres' Sache
 * und keine Zusicherung, die ein Fake herstellen könnte — die Tests behaupten
 * es deshalb auch nicht.
 */
import { randomUUID } from 'node:crypto';

import { describe, expect, it, vi, beforeEach } from 'vitest';

import type { PoolClient } from 'pg';

// Erzeugt statt ausgeschrieben: ein Passwort-Literal im Test hält der
// Secret-Scanner für ein echtes Geheimnis.
const SECRET = randomUUID();
const NEW_SECRET = randomUUID();

// Echte Verschlüsselung statt Attrappe: geprüft wird gerade, was in der
// Spalte landet. `config/env.js` liest die Variable erst beim dynamischen
// Import unten.
process.env.CREDENTIAL_ENCRYPTION_KEY = 'ab'.repeat(32);

const state: { links: unknown[]; sql: string[] } = { links: [], sql: [] };

const fakePostgres = {
  ensureInitialized: async () => {},
  transaction: async <T>(cb: (client: PoolClient) => Promise<T>): Promise<T> =>
    cb({} as PoolClient),
  transactionQueryOne: async (_client: PoolClient, sql: string) => {
    state.sql.push(sql);
    return { nextcloud_share_links: state.links };
  },
  transactionExec: async (_client: PoolClient, sql: string, params: unknown[]) => {
    state.sql.push(sql);
    state.links = JSON.parse(params[0] as string) as unknown[];
    return { changes: 1 };
  },
  exec: async () => ({ changes: 0 }),
  queryOne: async () => ({ nextcloud_share_links: state.links }),
};

vi.mock('../../../database/services/PostgresService.js', () => ({
  getPostgresInstance: () => fakePostgres,
}));

const { NextcloudShareManager } = await import('./shareManager.js');

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

beforeEach(() => {
  state.links = [];
  state.sql = [];
});

describe('findOrSaveShareLink', () => {
  it('legt einen neuen Link unter der Sperre an', async () => {
    const link = await NextcloudShareManager.findOrSaveShareLink(
      'user-1',
      ' https://w.example/s/Tok123 '
    );

    expect(state.sql[0]).toContain('FOR UPDATE');
    expect(link).toMatchObject({ share_link: 'https://w.example/s/Tok123', share_token: 'Tok123' });
    expect(state.links).toHaveLength(1);
  });

  it('gibt denselben Eintrag zurück, wenn dieselbe Freigabe anders geschrieben wird', async () => {
    const first = await NextcloudShareManager.findOrSaveShareLink(
      'user-1',
      'https://w.example/s/Tok123'
    );
    const second = await NextcloudShareManager.findOrSaveShareLink(
      'user-1',
      'https://w.example/s/Tok123/'
    );

    expect(second.id).toBe(first.id);
    expect(state.links).toHaveLength(1);
  });

  it('wirft bei einem Link ohne Freigabe-Token, ohne zu schreiben', async () => {
    await expect(
      NextcloudShareManager.findOrSaveShareLink('user-1', 'https://w.example/index.php')
    ).rejects.toThrow();
    expect(state.sql).toHaveLength(0);
  });
});

describe('saveShareLink', () => {
  it('reads and writes inside one transaction, and locks the row it read', async () => {
    await NextcloudShareManager.saveShareLink('user-1', 'https://w.example/s/Tok123', 'Anträge');

    // Ohne `FOR UPDATE` liest die zweite gleichzeitige Anfrage den alten Stand
    // und überschreibt danach den ersten Schreibvorgang.
    expect(state.sql[0]).toContain('FOR UPDATE');
    expect(state.sql[1]).toContain('UPDATE profiles');
  });

  it('gives a new link a UUID, not a timestamp', async () => {
    const link = await NextcloudShareManager.saveShareLink('user-1', 'https://w.example/s/Tok123');
    expect(link.id).toMatch(UUID_RE);
  });

  it('rejects a duplicate inside the lock, not before it', async () => {
    await NextcloudShareManager.saveShareLink('user-1', 'https://w.example/s/Tok123');
    state.sql = [];

    await expect(
      NextcloudShareManager.saveShareLink('user-1', 'https://w.example/s/Tok123')
    ).rejects.toThrow('already saved');

    // Die Prüfung sah den gesperrten Stand — vor der Sperre gelesen wäre sie
    // genau das Rennen, gegen das sie antritt.
    expect(state.sql[0]).toContain('FOR UPDATE');
    expect(state.links).toHaveLength(1);
  });

  it('keeps both links when two are added one after the other', async () => {
    await NextcloudShareManager.saveShareLink('user-1', 'https://w.example/s/AAA111');
    await NextcloudShareManager.saveShareLink('user-1', 'https://w.example/s/BBB222');
    expect(state.links).toHaveLength(2);
  });
});

describe('updateShareLink', () => {
  it('changes one link and leaves the other alone', async () => {
    const a = await NextcloudShareManager.saveShareLink('user-1', 'https://w.example/s/AAA111');
    await NextcloudShareManager.saveShareLink('user-1', 'https://w.example/s/BBB222');

    const updated = await NextcloudShareManager.updateShareLink('user-1', a.id, {
      label: 'Umbenannt',
    });

    expect(updated.label).toBe('Umbenannt');
    expect(state.links).toHaveLength(2);
  });

  it('refuses an id that is not in the list', async () => {
    await expect(
      NextcloudShareManager.updateShareLink('user-1', 'nope', { label: 'x' })
    ).rejects.toThrow('not found');
  });
});

describe('deleteShareLink', () => {
  it('removes exactly the named link', async () => {
    const a = await NextcloudShareManager.saveShareLink('user-1', 'https://w.example/s/AAA111');
    const b = await NextcloudShareManager.saveShareLink('user-1', 'https://w.example/s/BBB222');

    await NextcloudShareManager.deleteShareLink('user-1', a.id);

    expect((state.links as { id: string }[]).map((l) => l.id)).toEqual([b.id]);
  });

  it('still resolves a legacy timestamp id', async () => {
    // Bestandsdaten tragen `Date.now().toString()`. Die Spalten sind TEXT und
    // jeder Vergleich ist ein Stringvergleich — der Wechsel auf UUIDs ist
    // deshalb additiv und braucht keine Migration.
    state.links = [{ id: '1756382400000', share_link: 'https://w.example/s/Old999' }];

    await NextcloudShareManager.deleteShareLink('user-1', '1756382400000');
    expect(state.links).toEqual([]);
  });
});

describe('verschlüsselte Ablage', () => {
  it('schreibt Link, Token und Passwort nie im Klartext in die Spalte', async () => {
    await NextcloudShareManager.saveShareLink(
      'user-1',
      'https://w.example/s/Tok123',
      'Vorstand',
      'https://w.example',
      'Tok123',
      SECRET
    );

    const stored = JSON.stringify(state.links);
    expect(stored).not.toContain('Tok123');
    expect(stored).not.toContain(SECRET);
    expect(stored).toContain('Vorstand');

    const [link] = await NextcloudShareManager.getShareLinks('user-1');
    expect(link).toMatchObject({
      share_link: 'https://w.example/s/Tok123',
      share_token: 'Tok123',
      password: SECRET,
    });
  });

  it('liest Klartext-Altzeilen und verschlüsselt sie beim nächsten Schreiben', async () => {
    state.links = [
      {
        id: 'alt',
        share_link: 'https://w.example/s/AltTok',
        label: null,
        base_url: 'https://w.example',
        share_token: 'AltTok',
        is_active: true,
        created_at: '2026-01-01T00:00:00.000Z',
      },
    ];

    const [old] = await NextcloudShareManager.getShareLinks('user-1');
    expect(old).toMatchObject({ share_link: 'https://w.example/s/AltTok', password: null });

    await NextcloudShareManager.updateShareLink('user-1', 'alt', { password: NEW_SECRET });
    expect(JSON.stringify(state.links)).not.toContain('AltTok');
    const [updated] = await NextcloudShareManager.getShareLinks('user-1');
    expect(updated).toMatchObject({ share_token: 'AltTok', password: NEW_SECRET });

    await NextcloudShareManager.updateShareLink('user-1', 'alt', { label: 'Nur Name' });
    expect((await NextcloudShareManager.getShareLinks('user-1'))[0].password).toBe(NEW_SECRET);

    await NextcloudShareManager.updateShareLink('user-1', 'alt', { password: null });
    expect((await NextcloudShareManager.getShareLinks('user-1'))[0].password).toBeNull();
  });

  it('lässt einen unlesbaren Eintrag aus, ohne ihn beim Schreiben zu verlieren', async () => {
    const broken = { id: 'kaputt', share_link_enc: 'kein-chiffrat', is_active: true };
    state.links = [broken];

    expect(await NextcloudShareManager.getShareLinks('user-1')).toEqual([]);

    await NextcloudShareManager.saveShareLink('user-1', 'https://w.example/s/Tok999');
    expect(state.links).toHaveLength(2);
    expect(state.links).toContainEqual(broken);
  });
});
