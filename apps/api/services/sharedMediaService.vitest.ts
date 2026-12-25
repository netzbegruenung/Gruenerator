import { readFileSync } from 'fs';

import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The two listing queries over `shared_media` answer different questions, and the whole
 * point of this pair of tests is the contrast: creation feeds hide source images, the
 * Mediathek shows them. Asserting only the first would be a tautology — it would still
 * pass if the filter had leaked into `getMediaLibrary` and emptied the Mediathek.
 *
 * The service is exercised against a fake Postgres so the assertions are about the SQL and
 * its parameters, which is where the policy actually lives.
 */
const query = vi.fn<(sql: string, params: unknown[]) => Promise<unknown[]>>();
const queryOne = vi.fn<(sql: string, params: unknown[]) => Promise<unknown>>();

// The upload/create paths must not touch the repo's uploads/ directory — the
// success cases would otherwise leave untracked share folders behind.
vi.mock('fs/promises', () => ({
  default: {
    mkdir: vi.fn().mockResolvedValue(undefined),
    writeFile: vi.fn().mockResolvedValue(undefined),
    copyFile: vi.fn().mockResolvedValue(undefined),
    link: vi.fn().mockResolvedValue(undefined),
    access: vi.fn().mockResolvedValue(undefined),
    stat: vi.fn().mockResolvedValue({ size: 1 }),
    rm: vi.fn().mockResolvedValue(undefined),
  },
}));

const reportBackgroundError = vi.fn();
vi.mock('../utils/reportBackgroundError.js', () => ({ reportBackgroundError }));

vi.mock('../database/services/PostgresService.js', () => ({
  getPostgresInstance: () => ({
    ensureInitialized: vi.fn().mockResolvedValue(undefined),
    query,
    queryOne,
  }),
}));

// The canvas thumbnail purge reaches the service through this lazy accessor.
vi.mock('../routes/share/shareServices.js', () => ({
  getSharedMediaService: async () => {
    const { default: Service } = await import('./sharedMediaService.js');
    return new Service();
  },
}));

const { default: SharedMediaService } = await import('./sharedMediaService.js');
const { ORPHANED_SHARE_STATUSES, USER_VISIBLE_SHARE_STATUSES } =
  await import('./sharedMediaFilters.js');

/** The `fs.rm` from the module mock above — the reaper's file half runs through it. */
const rm = vi.mocked((await import('fs/promises')).default.rm);

/** The `content_origin` predicate, whitespace-insensitive. */
const ORIGIN_CLAUSE = /content_origin\s+IS\s+NULL\s+OR\s+content_origin\s*!=\s*ALL/i;

function lastCall(): { sql: string; params: unknown[] } {
  const call = query.mock.calls.at(-1);
  if (!call) throw new Error('no query was issued');
  return { sql: call[0], params: call[1] };
}

beforeEach(() => {
  query.mockReset().mockResolvedValue([]);
  queryOne.mockReset().mockResolvedValue({ total: '0' });
});

describe('getUserShares', () => {
  it('excludes source uploads, so creation feeds only show creations', async () => {
    const service = new SharedMediaService();
    await service.getUserShares('user-1', 'image', ['ready', 'draft'], 30);

    const { sql, params } = lastCall();
    expect(sql).toMatch(ORIGIN_CLAUSE);
    expect(params).toContainEqual(['upload']);
  });

  it("keeps 'unknown' visible — the backfill could not classify those rows", async () => {
    const service = new SharedMediaService();
    await service.getUserShares('user-1', 'image');

    const { sql, params } = lastCall();
    expect(sql).toMatch(ORIGIN_CLAUSE);
    const excluded = params.find((p): p is string[] => Array.isArray(p) && p.includes('upload'));
    expect(excluded).toEqual(['upload']);
    expect(excluded).not.toContain('unknown');
  });

  it('numbers its placeholders consecutively with the origin filter in place', async () => {
    const service = new SharedMediaService();
    await service.getUserShares('user-1', 'image', ['ready'], 5);

    const { sql, params } = lastCall();
    const used = [...sql.matchAll(/\$(\d+)/g)].map((m) => Number(m[1]));
    expect(new Set(used)).toEqual(new Set(params.map((_, i) => i + 1)));
  });

  it('narrows to reopenable Profilbilder by type and editor state', async () => {
    const service = new SharedMediaService();
    await service.getUserShares('user-1', 'image', null, 3, 'profilbild');

    const { sql, params } = lastCall();
    // The type alone would also match canvas exports of the profilbild template.
    const type = params.indexOf('profilbild') + 1;
    expect(sql).toMatch(new RegExp(`image_type = \\$${type}\\b`));
    expect(sql).toMatch(/image_metadata \? \$\d+/);
    const used = [...sql.matchAll(/\$(\d+)/g)].map((m) => Number(m[1]));
    expect(new Set(used)).toEqual(new Set(params.map((_, i) => i + 1)));
  });

  it('drops rows whose saved editor state does not parse', async () => {
    const valid = {
      v: 1,
      person: { x: 0, y: 0, scale: 0.85 },
      background: { kind: 'id', id: 'tanne' },
      stickers: [],
    };
    query.mockResolvedValueOnce([
      { share_token: 'ok', image_type: 'profilbild', image_metadata: { profilbild: valid } },
      { share_token: 'broken', image_type: 'profilbild', image_metadata: { profilbild: { v: 2 } } },
    ]);
    const service = new SharedMediaService();
    const rows = await service.getUserShares('user-1', 'image', null, 3, 'profilbild');
    expect(rows.map((r) => r.share_token)).toEqual(['ok']);
  });

  it('adds no editor clause without a filter', async () => {
    const service = new SharedMediaService();
    await service.getUserShares('user-1', 'image', null, 3);

    expect(lastCall().sql).not.toMatch(/image_metadata \?/);
  });
});

describe('getMediaLibrary', () => {
  it('does NOT exclude uploads — the Mediathek is where they belong', async () => {
    const service = new SharedMediaService();
    await service.getMediaLibrary('user-1', { type: 'image' });

    expect(lastCall().sql).not.toMatch(ORIGIN_CLAUSE);
  });

  it('counts with the same filters as the page, so hasMore ends while searching (#4681)', async () => {
    query.mockResolvedValueOnce([]);
    queryOne.mockResolvedValueOnce({ total: '0' });
    const service = new SharedMediaService();
    await service.getMediaLibrary('user-1', {
      type: 'image',
      search: 'wahl',
      limit: 10,
      offset: 20,
    });

    const page = lastCall();
    const [countSql, countParams] = queryOne.mock.calls.at(-1)!;
    expect(countSql).toContain('media_type = $2');
    expect(countSql).toContain('title ILIKE $3 OR alt_text ILIKE $3');
    expect(countParams).toEqual(['user-1', 'image', '%wahl%']);
    expect(page.sql).toContain('LIMIT $4 OFFSET $5');
    expect(page.params).toEqual(['user-1', 'image', '%wahl%', 10, 20]);
  });
});

/**
 * The Mediathek has no item cap. It used to have one, enforced first by
 * *deleting* the user's oldest library rows and their files on every write path
 * (until #2980), then by refusing uploads at 100 items. Neither may come back:
 * an upload counts nothing, refuses nothing and deletes nothing.
 */

const PNG_1PX = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64'
);

function acceptingInserts(): InstanceType<typeof SharedMediaService> {
  queryOne.mockImplementation(() =>
    Promise.resolve({ id: 'row-1', share_token: 'tok', created_at: new Date() })
  );
  return new SharedMediaService();
}

describe('no library cap', () => {
  it.each(['upload', 'ai_generated', 'canvas-mint', 'canvas-thumbnail'] as const)(
    'stores a %s upload without counting or evicting anything',
    async (uploadSource) => {
      const result = await acceptingInserts().uploadMediaFile('user-1', {
        fileBuffer: PNG_1PX,
        originalFilename: 'foto.png',
        mimeType: 'image/png',
        title: null,
        altText: null,
        uploadSource,
      });

      expect(result.shareToken).toBe('tok');
      const statements = [...queryOne.mock.calls, ...query.mock.calls].map(([sql]) => sql);
      expect(statements.some((sql) => sql.includes('COUNT(*)'))).toBe(false);
      expect(statements.some((sql) => sql.includes('DELETE'))).toBe(false);
    }
  );

  it('keeps an infographic illustration out of the Mediathek but marks it as KI', async () => {
    await acceptingInserts().uploadMediaFile('user-1', {
      fileBuffer: PNG_1PX,
      originalFilename: 'infografik-illustration.png',
      mimeType: 'image/png',
      title: 'Infografik-Illustration (KI)',
      altText: null,
      uploadSource: 'sharepic-illustration',
    });

    const insert = queryOne.mock.calls.find(([sql]) => sql.includes('INSERT INTO shared_media'));
    const params = insert?.[1] as unknown[];
    expect(params[9]).toBe(false); // is_library_item
    expect(params[14]).toBe('ki'); // content_origin
  });

  it('createImageShare deletes nothing', async () => {
    const share = await acceptingInserts().createImageShare('user-1', {
      imageBase64: `data:image/png;base64,${PNG_1PX.toString('base64')}`,
      title: 'Sharepic',
      metadata: {},
      status: 'draft',
    });

    expect(share.shareToken).toBe('tok');
    const statements = [...queryOne.mock.calls, ...query.mock.calls].map(([sql]) => sql);
    expect(statements.some((sql) => sql.includes('DELETE'))).toBe(false);
  });
});

/**
 * #3009: `cloneTemplate` was a second writer of `status = 'processing'` on a path
 * with nothing asynchronous behind it, and no transition ever promoted the row.
 * Canvas autosave then took the update branch — `updateImageShare` writes
 * `file_path` but never `status` — so a template clone the user edited and saved
 * held a finished sharepic in a status hidden from the Mediathek, the
 * recent-activity strip, `/api/content` and chat media, with `/preview` answering
 * 202. The clone flow is gone; these two guards are what stop it coming back.
 *
 * They also carry the proof the backfill migration relies on
 * (`zz_20260828_shared_media_promote_stuck_template_clones.sql`): if `'processing'`
 * is only ever minted alongside a NULL `file_path`, and only `finalizeVideoShare`
 * clears it — writing `file_path` and `status` in one statement — then
 * `status='processing' AND file_path IS NOT NULL` selects exactly the stranded
 * rows and nothing mid-flight. Source-reading rather than behavioural, because the
 * claim is about which code paths exist, which no amount of fixture setup can show.
 */
// Comments are blanked rather than deleted so every offset still points at the
// same place. Without this a doc comment — such as one discussing
// rows "stuck in 'processing'" — counts as a writer, and the guard passes or
// fails on prose.
const SERVICE_SOURCE = readFileSync(
  new URL('./sharedMediaService.ts', import.meta.url),
  'utf8'
).replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, (m) => m.replace(/[^\n]/g, ' '));

/** The class method a given source offset sits inside. */
function enclosingMethod(source: string, offset: number): string {
  const heads = [...source.slice(0, offset).matchAll(/\n {2}(?:async )?([A-Za-z_]\w*)\(/g)];
  const last = heads.at(-1);
  if (!last) throw new Error(`no enclosing method for offset ${offset}`);
  return last[1];
}

describe("the 'processing' status", () => {
  it('is minted only by createPendingVideoShare, which leaves file_path NULL', () => {
    const writers = [...SERVICE_SOURCE.matchAll(/'processing'/g)].map((m) =>
      enclosingMethod(SERVICE_SOURCE, m.index ?? 0)
    );

    // Non-vacuity: the video render path must still be there, or this test would
    // pass for the wrong reason after an unrelated refactor.
    expect(writers).toContain('createPendingVideoShare');
    expect(new Set(writers)).toEqual(new Set(['createPendingVideoShare']));
  });

  it('is cleared only by finalizeVideoShare, which sets file_path in the same statement', () => {
    // SQL status writes only — the destructuring default in createImageShare
    // (`status = 'ready'` in a parameter list) is not one.
    const promoters = [...SERVICE_SOURCE.matchAll(/SET[^`]*?\bstatus\s*=/gs)].map((m) =>
      enclosingMethod(SERVICE_SOURCE, m.index ?? 0)
    );

    expect(new Set(promoters)).toEqual(new Set(['finalizeVideoShare', 'markShareFailed']));

    // updateImageShare is the write the canvas autosave makes on an existing
    // token. It must stay off this list: a row it touches keeps whatever status
    // it already had, which is how a 'processing' row survived being finished.
    expect(promoters).not.toContain('updateImageShare');

    const finalize = SERVICE_SOURCE.slice(
      SERVICE_SOURCE.indexOf('async finalizeVideoShare('),
      SERVICE_SOURCE.indexOf('async markShareFailed(')
    );
    expect(finalize).toMatch(/SET file_path = \$1[^`]*status = 'ready'/);
  });
});

/**
 * The reaper is the one path in this service that deletes a user's row without
 * the user asking, so the tests are mostly about what it must NOT reach: rows a
 * listing shows, and rows too young to be provably stuck. The files matter as
 * much as the row — a DELETE that leaves the bytes behind is the opposite of
 * the point (#2989).
 */
describe('reapOrphanedShares', () => {
  /** Every DELETE ... RETURNING answers with these rows. */
  function withReapedRows(
    rows: Array<{ share_token: string; status: string; file_size: number | null }>
  ): InstanceType<typeof SharedMediaService> {
    query.mockImplementation((sql: string) =>
      Promise.resolve(sql.includes('DELETE FROM shared_media') ? rows : [])
    );
    return new SharedMediaService();
  }

  beforeEach(() => {
    rm.mockClear();
  });

  it('only ever names the orphaned statuses — never one a listing shows', async () => {
    const service = withReapedRows([]);
    await service.reapOrphanedShares(24);

    const { sql, params } = lastCall();
    expect(sql).toContain('DELETE FROM shared_media');
    expect(params[0]).toEqual([...ORPHANED_SHARE_STATUSES]);
    for (const visible of USER_VISIBLE_SHARE_STATUSES) {
      expect(params[0]).not.toContain(visible);
    }
  });

  it('bounds the delete by age, so a render still in flight survives', async () => {
    const service = withReapedRows([]);
    await service.reapOrphanedShares(24);

    const { sql, params } = lastCall();
    expect(sql).toMatch(/created_at\s*<\s*NOW\(\)\s*-\s*make_interval/i);
    expect(params[1]).toBe(24);
  });

  it('removes the files of every row it deleted, not just the row', async () => {
    const service = withReapedRows([
      { share_token: 'tok-a', status: 'failed', file_size: 1024 },
      { share_token: 'tok-b', status: 'processing', file_size: null },
    ]);

    const reaped = await service.reapOrphanedShares(24);

    expect(reaped).toEqual([
      { shareToken: 'tok-a', status: 'failed', fileSize: 1024 },
      { shareToken: 'tok-b', status: 'processing', fileSize: 0 },
    ]);
    const removed = rm.mock.calls.map(([dir]) => String(dir));
    expect(removed.some((d) => d.endsWith('/tok-a'))).toBe(true);
    expect(removed.some((d) => d.endsWith('/tok-b'))).toBe(true);
  });

  it('never deletes a row that carries a file, whatever its status says', async () => {
    const service = withReapedRows([]);
    await service.reapOrphanedShares(24);

    // `cloneTemplate` used to write 'processing' with no render behind it while
    // `updateImageShare` gave that row a file_path without ever clearing the
    // status (#3009). That producer is retired, but `updateImageShare` still
    // writes file_path and never status, so the contradiction remains
    // reachable. Dropping this clause deletes finished sharepics.
    expect(lastCall().sql).toMatch(/file_path\s+IS\s+NULL/i);
  });

  it('touches no disk when there is nothing to reap', async () => {
    const service = withReapedRows([]);

    expect(await service.reapOrphanedShares(24)).toEqual([]);
    expect(rm).not.toHaveBeenCalled();
  });
});

describe('reapUnclaimedStudioAssetUploads', () => {
  beforeEach(() => {
    rm.mockClear();
  });

  it('deletes only old studio-asset uploads no gallery row (trashed or not) points at', async () => {
    query.mockResolvedValueOnce([]);
    await new SharedMediaService().reapUnclaimedStudioAssetUploads(24);

    const { sql, params } = lastCall();
    expect(sql).toContain('DELETE FROM shared_media');
    expect(sql).toMatch(/created_at\s*<\s*NOW\(\)\s*-\s*make_interval/i);
    expect(sql).toContain('NOT EXISTS (SELECT 1 FROM studio_assets sa WHERE sa.media_id = sm.id)');
    // A purged public asset leaves a claimed upload without a gallery row.
    expect(sql).toContain('sm.claimed_at IS NULL');
    // A trashed gallery item still owns its upload until the purge.
    expect(sql).not.toMatch(/sa\.deleted_at/);
    expect(params).toEqual(['studio-asset', 24]);
    expect(rm).not.toHaveBeenCalled();
  });

  it('removes the files of every upload it deleted', async () => {
    query.mockResolvedValueOnce([{ share_token: 'tok-s', status: 'ready', file_size: '2048' }]);
    const reaped = await new SharedMediaService().reapUnclaimedStudioAssetUploads(24);

    expect(reaped).toEqual([{ shareToken: 'tok-s', status: 'ready', fileSize: 2048 }]);
    expect(rm.mock.calls.some(([dir]) => String(dir).endsWith('/tok-s'))).toBe(true);
  });
});

/**
 * Every status literal `sharedMediaService.ts` writes, across the three shapes
 * it uses to write one:
 *
 *   `status: 'ready'`                     — an object property or a default
 *   `SET status = 'failed'`               — an UPDATE
 *   `(…, status, …) VALUES (…, 'x', …)`   — an INSERT, positionally
 *
 * The third is the one that matters and the one a naive regex misses:
 * `createPendingVideoShare` puts `'processing'` in a VALUES tuple, so the
 * literal never appears next to the word `status` at all. It is recovered by
 * matching the column's index in the column list against the same index in the
 * tuple. (The form was introduced by `cloneTemplate`, which has since been
 * retired; the surviving insert exercises the same shape.)
 *
 * `'draft'` is deliberately absent from the result: the service only ever
 * receives it as a parameter (`createImageShare`'s `status` argument), never
 * writes it as a literal.
 */
function statusLiteralsIn(source: string): Set<string> {
  const found = new Set<string>();

  for (const m of source.matchAll(/status\s*(?::|=)\s*'([a-z_]+)'/g)) {
    found.add(m[1]);
  }

  // INSERT … (cols) VALUES (vals): find `status` in the column list, read the
  // literal sitting at the same position in the tuple.
  const inserts = source.matchAll(
    /INSERT\s+INTO\s+shared_media\s*\(([^)]*)\)\s*VALUES\s*\(([^)]*)\)/gis
  );
  for (const insert of inserts) {
    const columns = insert[1].split(',').map((c) => c.trim());
    const values = insert[2].split(',').map((v) => v.trim());
    const at = columns.indexOf('status');
    if (at === -1) continue;
    const literal = /^'([a-z_]+)'$/.exec(values[at] ?? '');
    if (literal) found.add(literal[1]);
  }

  return found;
}

/**
 * The two status sets have to stay complementary: anything that is neither
 * user-visible nor orphaned is a row no surface shows and no job removes —
 * exactly the state #2989 was filed about.
 */
describe('share status policy', () => {
  it('never classifies the same status as both visible and orphaned', () => {
    const overlap = ORPHANED_SHARE_STATUSES.filter((s) =>
      (USER_VISIBLE_SHARE_STATUSES as readonly string[]).includes(s)
    );
    expect(overlap).toEqual([]);
  });

  it('covers every status the service writes', () => {
    const source = readFileSync(new URL('./sharedMediaService.ts', import.meta.url), 'utf8');
    const written = statusLiteralsIn(source);

    // Non-vacuity, and specifically the two forms this scan has to handle: the
    // first version of this test only understood `status: 'x'` / `status = 'x'`
    // and so never saw an insert that names `status` in the column list and puts
    // the literal in the VALUES tuple. A guard that guards nothing looks exactly
    // like a guard that holds.
    expect([...written].sort()).toEqual(['failed', 'processing', 'ready']);

    const classified = new Set<string>([
      ...USER_VISIBLE_SHARE_STATUSES,
      ...ORPHANED_SHARE_STATUSES,
    ]);
    expect([...written].filter((s) => !classified.has(s))).toEqual([]);
  });
});

/**
 * The Papierkorb lifecycle. Trash touches nothing but `deleted_at`, so the files
 * (and the quota slot) stay until the purge; only the purge runs the old hard
 * delete, and only after its conditional DELETE actually removed the row.
 */
describe('Papierkorb', () => {
  /** Every statement and every `fs.rm`, in order. */
  const effects: string[] = [];

  function db(
    opts: { owner?: string | null; trashed?: boolean; deleted?: number; source?: string } = {}
  ): void {
    const owner = opts.owner === undefined ? 'user-1' : opts.owner;
    query.mockImplementation((sql: string) => {
      const s = sql.replace(/\s+/g, ' ').trim();
      effects.push(s.split(' WHERE ')[0]);
      if (s.startsWith('SELECT user_id, upload_source FROM shared_media')) {
        return Promise.resolve(
          owner && !opts.trashed ? [{ user_id: owner, upload_source: opts.source ?? 'upload' }] : []
        );
      }
      if (s.startsWith('SELECT share_token, title')) {
        return Promise.resolve(
          owner && opts.trashed
            ? [
                {
                  share_token: 'tok-1',
                  title: 'Plakat',
                  original_filename: null,
                  media_type: 'image',
                  deleted_at: new Date('2026-09-01T10:00:00Z'),
                  user_id: owner,
                },
              ]
            : []
        );
      }
      if (s.startsWith('DELETE FROM shared_media')) {
        return Promise.resolve(Array.from({ length: opts.deleted ?? 0 }, () => ({ id: 'row-1' })));
      }
      return Promise.resolve([]);
    });
  }

  beforeEach(() => {
    effects.length = 0;
    reportBackgroundError.mockClear();
    rm.mockReset().mockImplementation((target) => {
      effects.push(`rm ${String(target).split('/').slice(-1)[0]}`);
      return Promise.resolve();
    });
  });

  it('trash only sets deleted_at — no DELETE, the files stay', async () => {
    db();
    expect(await new SharedMediaService().trashShare('user-1', 'tok-1')).toBe('ok');
    expect(effects).toEqual([
      'SELECT user_id, upload_source FROM shared_media',
      'UPDATE shared_media SET deleted_at = now()',
    ]);
    expect(rm).not.toHaveBeenCalled();
  });

  it('refuses a Sticker/Hintergrund file: the studio_assets row owns it', async () => {
    db({ source: 'studio-asset' });
    expect(await new SharedMediaService().trashShare('user-1', 'tok-1')).toBe('studio_asset');
    expect(effects.some((e) => e.startsWith('UPDATE'))).toBe(false);
  });

  it('trash, restore and purge-now answer the same owner check', async () => {
    db({ owner: 'user-2' });
    const service = new SharedMediaService();
    expect(await service.trashShare('user-1', 'tok-1')).toBe('forbidden');

    db({ owner: 'user-2', trashed: true });
    expect(await service.getTrashedShare('user-1', 'tok-1')).toBe('forbidden');
    expect(await service.restoreShare('user-1', 'tok-1')).toBe('forbidden');

    db({ owner: null });
    expect(await service.trashShare('user-1', 'tok-1')).toBe('not_found');
    expect(effects.some((e) => e.startsWith('UPDATE'))).toBe(false);
  });

  it('restore clears only deleted_at, so the public link comes back as it was', async () => {
    db({ trashed: true });
    expect(await new SharedMediaService().restoreShare('user-1', 'tok-1')).toBe('ok');

    const update = query.mock.calls.at(-1)![0];
    expect(update).toContain('SET deleted_at = NULL');
    expect(update).not.toMatch(/expires_at|password_hash/);
  });

  it('hides a trashed share from the public link and every listing', async () => {
    const service = new SharedMediaService();
    await service.getShareByToken('tok-1');
    await service.getMediaById('user-1', 'row-1');
    expect(queryOne.mock.calls.map(([sql]) => sql)).toEqual([
      expect.stringContaining('sm.deleted_at IS NULL'),
      expect.stringContaining('deleted_at IS NULL'),
    ]);

    await service.getUserShares('user-1', 'image');
    expect(lastCall().sql).toContain('deleted_at IS NULL');

    queryOne.mockClear();
    await service.getMediaLibrary('user-1', { type: 'image' });
    expect(lastCall().sql).toContain('deleted_at IS NULL');
    expect(queryOne.mock.calls[0]![0]).toContain('deleted_at IS NULL');
  });

  it('purge deletes the trashed row conditionally, then the share directory', async () => {
    db({ deleted: 1 });
    const cutoff = new Date('2026-08-30T00:00:00Z');
    expect(await new SharedMediaService().purgeShare('tok-1', cutoff)).toBe(true);

    const [sql, params] = query.mock.calls[0]!;
    expect(sql).toContain('deleted_at IS NOT NULL');
    expect(sql).toContain('deleted_at < $2');
    expect(sql).toContain('RETURNING id');
    expect(params).toEqual(['tok-1', cutoff]);
    expect(effects).toEqual(['DELETE FROM shared_media', 'rm tok-1']);
  });

  it('touches no file when the row was restored meanwhile (0 rows)', async () => {
    db({ deleted: 0 });
    expect(await new SharedMediaService().purgeShare('tok-1', null)).toBe(false);
    expect(effects).toEqual(['DELETE FROM shared_media']);
    expect(rm).not.toHaveBeenCalled();
  });

  it('reports a failing file removal and never rethrows once the row is gone', async () => {
    db({ deleted: 1 });
    rm.mockRejectedValueOnce(new Error('EACCES'));
    expect(await new SharedMediaService().purgeShare('tok-1', null)).toBe(true);
    expect(reportBackgroundError).toHaveBeenCalledWith(
      expect.any(Error),
      expect.objectContaining({ job: 'trash-purge', kind: 'shared_media', id: 'tok-1' })
    );
  });

  it('purges an internal thumbnail without a detour through the Papierkorb', async () => {
    db({ deleted: 1 });
    expect(await new SharedMediaService().purgeInternalShare('tok-1')).toBe(true);

    const [sql] = query.mock.calls[0]!;
    expect(sql).toContain('COALESCE(is_library_item, TRUE) = FALSE');
    expect(sql).not.toContain('deleted_at');
    expect(effects).toEqual(['DELETE FROM shared_media', 'rm tok-1']);
  });

  describe('a replaced canvas thumbnail', () => {
    /** A fake `shared_media` that applies the purge's WHERE clause to one row. */
    function shareRow(row: { upload_source: string; is_library_item: boolean }) {
      query.mockImplementation((sql: string, params: unknown[]) => {
        effects.push(sql.replace(/\s+/g, ' ').trim().split(' WHERE ')[0]);
        const [token, owner, sources] = params as [string, string | null, string[] | null];
        const matches =
          token === 'tok-1' &&
          !row.is_library_item &&
          owner === null &&
          sql.includes('upload_source = ANY($3)') &&
          (sources === null || sources.includes(row.upload_source));
        return Promise.resolve(matches ? [{ id: 'row-1' }] : []);
      });
    }

    it('purges a real canvas thumbnail share', async () => {
      const { deleteReplacedThumbnailShare } = await import('./canvas/canvasRepository.js');
      shareRow({ upload_source: 'canvas-thumbnail', is_library_item: false });
      await deleteReplacedThumbnailShare('/api/share/tok-1/download');
      expect(effects).toEqual(['DELETE FROM shared_media', 'rm tok-1']);
    });

    it('purges nothing when the thumbnail pointed at a gallery item', async () => {
      const { deleteReplacedThumbnailShare } = await import('./canvas/canvasRepository.js');
      shareRow({ upload_source: 'studio-asset', is_library_item: false });
      await deleteReplacedThumbnailShare('/api/share/tok-1/download');
      expect(effects).toEqual(['DELETE FROM shared_media']);
    });
  });

  const profilbildMeta = (url: string) => ({
    profilbild: {
      v: 1,
      person: { x: 0, y: 0, scale: 1 },
      background: { kind: 'custom', url },
      stickers: [],
    },
  });

  it('purging a saved Profilbild also purges its own background upload, owner-scoped', async () => {
    query.mockImplementation((sql: string) => {
      effects.push(sql.replace(/\s+/g, ' ').trim().split(' WHERE ')[0]);
      return Promise.resolve([
        {
          id: 'row-1',
          user_id: 'user-1',
          image_type: 'profilbild',
          image_metadata: profilbildMeta('/api/share/bg-1-000000000000000000000000000/download'),
        },
      ]);
    });
    expect(await new SharedMediaService().purgeShare('tok-1', null)).toBe(true);

    expect(effects).toEqual([
      'DELETE FROM shared_media',
      'rm tok-1',
      'DELETE FROM shared_media',
      'rm bg-1-000000000000000000000000000',
    ]);
    const [sql, params] = query.mock.calls[1]!;
    expect(sql).toContain('COALESCE(is_library_item, TRUE) = FALSE');
    expect(sql).toContain('user_id = $2');
    expect(sql).toContain('upload_source = $3');
    expect(params).toEqual(['bg-1-000000000000000000000000000', 'user-1', 'profilbild-background']);
  });

  it('never purges a gallery background the Profilbild only picked', async () => {
    // The person's own Studio gallery item: non-library, same owner — only its source differs.
    const galleryShare = {
      share_token: 'bg-gal-00000000000000000000000000',
      user_id: 'user-1',
      is_library_item: false,
      upload_source: 'studio-asset',
    };
    query.mockImplementation((sql: string, params: unknown[]) => {
      const s = sql.replace(/\s+/g, ' ').trim();
      effects.push(s.split(' WHERE ')[0]);
      if (params[0] === 'tok-1') {
        return Promise.resolve([
          {
            id: 'row-1',
            user_id: 'user-1',
            image_type: 'profilbild',
            image_metadata: profilbildMeta(`/api/share/${galleryShare.share_token}/download`),
          },
        ]);
      }
      const matches =
        params[0] === galleryShare.share_token &&
        !galleryShare.is_library_item &&
        params[1] === galleryShare.user_id &&
        (!s.includes('upload_source = $3') || params[2] === galleryShare.upload_source);
      return Promise.resolve(matches ? [{ id: 'bg-row' }] : []);
    });
    expect(await new SharedMediaService().purgeShare('tok-1', null)).toBe(true);

    expect(effects).toEqual(['DELETE FROM shared_media', 'rm tok-1', 'DELETE FROM shared_media']);
  });

  it('leaves the background alone for a canvas export that only shares the image type', async () => {
    query.mockResolvedValueOnce([
      { id: 'row-1', user_id: 'user-1', image_type: 'profilbild', image_metadata: {} },
    ]);
    expect(await new SharedMediaService().purgeShare('tok-1', null)).toBe(true);
    expect(query).toHaveBeenCalledTimes(1);
  });

  it('an update that swaps the own background photo purges the old upload only', async () => {
    queryOne.mockResolvedValueOnce({
      id: 'row-1',
      file_path: 'tok-1/media.png',
      image_type: 'profilbild',
      image_metadata: profilbildMeta('/api/share/bg-old-0000000000000000000000000/download'),
    });
    query.mockResolvedValue([{ id: 'bg-row' }]);
    const service = new SharedMediaService();
    await service.updateImageShare('user-1', 'tok-1', {
      imageBase64: 'data:image/png;base64,AAAA',
      metadata: profilbildMeta('/api/share/bg-new-0000000000000000000000000/download'),
    });
    const purges = query.mock.calls.filter(([sql]) => sql.includes('DELETE FROM shared_media'));
    expect(purges.map(([, params]) => params)).toEqual([
      ['bg-old-0000000000000000000000000', 'user-1', 'profilbild-background'],
    ]);

    query.mockClear();
    queryOne.mockResolvedValueOnce({
      id: 'row-1',
      file_path: 'tok-1/media.png',
      image_type: 'profilbild',
      image_metadata: profilbildMeta('/api/share/bg-new-0000000000000000000000000/download'),
    });
    await service.updateImageShare('user-1', 'tok-1', {
      imageBase64: 'data:image/png;base64,AAAA',
      metadata: profilbildMeta('/api/share/bg-new-0000000000000000000000000/download'),
    });
    expect(query.mock.calls.some(([sql]) => sql.includes('DELETE FROM shared_media'))).toBe(false);
  });
});
