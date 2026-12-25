import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mediathekResponseSchema } from '@gruenerator/contracts';

const query = vi.fn<(sql: string, params: unknown[]) => Promise<unknown[]>>();

vi.mock('../../database/services/PostgresService/PostgresService.js', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  getPostgresInstance: () => ({ query }),
}));

const { listMediathek } = await import('./mediathekQueries.js');

const mediaRow = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  share_token: `tok-${id}`,
  media_type: 'image',
  title: `Bild ${id}`,
  thumbnail_path: 'thumb.webp',
  file_size: 1000,
  mime_type: 'image/png',
  duration: null,
  image_type: 'freeform',
  image_metadata: null,
  status: 'draft',
  download_count: 0,
  view_count: 0,
  created_at: new Date('2026-10-01T10:00:00Z'),
  alt_text: null,
  upload_source: 'canvas-editor',
  original_filename: null,
  content_origin: 'sharepic',
  ...extra,
});

/** Answers the page query, then each hydration query by the table it reads. */
function respond(page: Array<{ kind: string; id: string }>, rows: Record<string, unknown[]>) {
  query.mockImplementation((sql) => {
    if (sql.includes('WITH entries')) {
      const total = String(page.length + 3);
      return Promise.resolve(
        page.length ? page.map((p) => ({ ...p, total })) : [{ kind: null, id: null, total }]
      );
    }
    if (sql.includes('FROM shared_media')) return Promise.resolve(rows.media ?? []);
    if (sql.includes('FROM subtitler_projects')) return Promise.resolve(rows.video ?? []);
    if (sql.includes('INNER JOIN video_projects')) return Promise.resolve(rows.videoProject ?? []);
    if (sql.includes('FROM collaborative_documents')) return Promise.resolve(rows.canvas ?? []);
    return Promise.resolve([]);
  });
}

const pageSql = () => query.mock.calls.find(([sql]) => sql.includes('WITH entries'))![0];

beforeEach(() => {
  query.mockReset();
});

describe('listMediathek', () => {
  // node-postgres hands a BIGINT back as a string; a numeric mock hid that the
  // wire schema then dropped every shared_media row from the Mediathek.
  it('keeps a media row whose BIGINT file_size arrives as a string', async () => {
    respond([{ kind: 'media', id: 'm1' }], {
      media: [mediaRow('m1', { file_size: '2048', content_origin: 'ki' })],
    });
    const result = await listMediathek('user-1', { typ: 'all' });
    expect(result.items).toHaveLength(1);
    expect(result.items[0]).toMatchObject({ kind: 'media', id: 'm1', fileSize: 2048 });
  });

  it('keeps the page order across kinds and includes autosaved drafts', async () => {
    respond(
      [
        { kind: 'video', id: 'r1' },
        { kind: 'media', id: 'm1' },
        { kind: 'canvas', id: 'c1' },
      ],
      {
        media: [mediaRow('m1')],
        video: [
          {
            id: 'r1',
            title: 'Reel',
            thumbnail_path: null,
            video_metadata: null,
            sort_date: new Date(),
          },
        ],
        canvas: [
          {
            id: 'c1',
            title: 'Plakat',
            updated_at: new Date(),
            thumbnail_url: null,
            creator_name: null,
            access_type: 'owner',
          },
        ],
      }
    );

    const result = await listMediathek('u1', { limit: '3' });

    expect(result.items.map((i) => `${i.kind}:${i.id}`)).toEqual([
      'video:r1',
      'media:m1',
      'canvas:c1',
    ]);
    expect(result.items[1]).toMatchObject({ kind: 'media', status: 'draft', shareToken: 'tok-m1' });
    expect(result).toMatchObject({ total: 6, hasMore: true });
    expect(pageSql()).toContain(`status IN ('ready', 'draft')`);
  });

  it('drops a row that is gone by the second read instead of failing', async () => {
    respond(
      [
        { kind: 'media', id: 'm1' },
        { kind: 'media', id: 'gone' },
      ],
      { media: [mediaRow('m1')] }
    );

    const result = await listMediathek('u1', {});

    expect(result.items.map((i) => i.id)).toEqual(['m1']);
  });

  it('keeps the total when the page lands past the end', async () => {
    respond([], {});

    const result = await listMediathek('u1', { offset: '100' });

    expect(result).toMatchObject({ items: [], total: 3, hasMore: false });
  });

  it.each([
    ['sharepic', `kind = 'canvas'`],
    ['ki', `origin = 'ki'`],
    ['reel', `kind = 'video'`],
    ['upload', `origin = 'upload'`],
  ] as const)('narrows ?typ=%s in SQL', async (typ, clause) => {
    respond([], {});

    await listMediathek('u1', { typ });

    expect(pageSql()).toContain(clause);
  });

  it('puts the search into the counted query, so total matches the hits', async () => {
    respond([], {});

    await listMediathek('u1', { search: 'Klima' });

    const [sql, params] = query.mock.calls[0]!;
    expect(sql).toMatch(/filtered AS \([\s\S]*title ILIKE \$4[\s\S]*COUNT\(\*\) FROM filtered/);
    expect(params[3]).toBe('%Klima%');
  });

  it('keeps only canvas documents for the design filter and narrows by format', async () => {
    respond([], {});

    await listMediathek('u1', { typ: 'design', format: 'story-portrait' });

    const [sql, params] = query.mock.calls[0]!;
    expect(sql).toMatch(/WHERE kind = 'canvas' AND TRUE AND format = \$4/);
    expect(params[3]).toBe('story-portrait');
  });

  it('leaves uploaded videos out — the Video-Editor project stands for them', async () => {
    respond([], {});

    await listMediathek('u1', {});

    expect(pageSql()).toContain(
      `NOT (media_type = 'video' AND (content_origin = 'upload' OR upload_source = 'upload'))`
    );
  });

  it('lists edited Video-Editor projects as videos', async () => {
    respond([], {});

    await listMediathek('u1', { typ: 'video' });

    const sql = pageSql();
    expect(sql).toContain(`SELECT 'videoProject'`);
    expect(sql).toContain('yjs_document_updates');
    expect(query.mock.calls[0]![1]).toContain('video');
  });

  it.each([
    ['a video clip with a poster', 'video', true, '/api/share/tok/thumbnail'],
    ['a video clip without a poster yet', 'video', false, null],
    ['an image', 'image', false, '/api/share/tok/preview?w=400'],
    ['no Mediathek media', null, null, null],
  ] as const)('shows %s as the project tile', async (_label, mediaType, hasThumb, url) => {
    respond([{ kind: 'videoProject', id: 'v1' }], {
      videoProject: [
        {
          id: 'v1',
          title: 'Wahlkampf-Reel',
          updated_at: new Date('2026-11-20T10:00:00Z'),
          slug_suffix: 'abc123',
          poster_token: mediaType ? 'tok' : null,
          poster_media_type: mediaType,
          poster_has_thumbnail: hasThumb,
        },
      ],
    });

    const result = await listMediathek('u1', {});

    expect(result.items[0]).toMatchObject({
      kind: 'videoProject',
      id: 'v1',
      href: expect.stringMatching(/^\/studio\/videoeditor\/.*abc123$/),
      thumbnailUrl: url,
    });
  });
});

describe('listMediathek with office=1 (the Workplace)', () => {
  const officeRow = (id: string, subtype: string) => ({
    id,
    title: `Doc ${id}`,
    updated_at: new Date('2026-12-01T10:00:00Z'),
    document_subtype: subtype,
    content: '<p>Text</p>',
    creator_name: 'Anna',
    access_type: 'owner',
    group_shares: [],
  });

  it('leaves office documents out unless the client asks for them', async () => {
    respond([], {});
    await listMediathek('user-1', { typ: 'all' });
    expect(pageSql()).not.toContain("SELECT 'office'");
  });

  it('lists documents and boards the user may open, in page order', async () => {
    query.mockImplementation((sql) => {
      if (sql.includes('WITH entries'))
        return Promise.resolve([
          { kind: 'office', id: 'b1', total: '2' },
          { kind: 'office', id: 'd1', total: '2' },
        ]);
      if (sql.includes('FROM collaborative_documents'))
        return Promise.resolve([officeRow('d1', 'blank'), officeRow('b1', 'boards')]);
      return Promise.resolve([]);
    });
    const result = await listMediathek('user-1', { typ: 'all', office: '1' });
    expect(mediathekResponseSchema.safeParse(result).success).toBe(true);
    expect(result.items.map((item) => [item.kind, item.id])).toEqual([
      ['office', 'b1'],
      ['office', 'd1'],
    ]);
    const sql = pageSql();
    expect(sql).toContain("SELECT 'office'");
    // Shared and group documents count, trashed ones and archived boards do not.
    expect(sql).toContain('cd.permissions ? $1::text');
    expect(sql).toContain('cd.is_deleted = false');
    expect(sql).toContain('is_archived');
  });

  it('narrows to presentations across office decks and slide canvases', async () => {
    respond([], {});
    await listMediathek('user-1', { typ: 'pres', office: '1' });
    expect(pageSql()).toContain(
      "((kind = 'office' AND subtype IN ('presentations', 'canvas')) OR (kind = 'canvas' AND format = 'slide-16-9'))"
    );
  });

  it('searches the document text as well as the title', async () => {
    respond([], {});
    await listMediathek('user-1', { typ: 'doc', search: 'Haushalt', office: '1' });
    const [sql, params] = query.mock.calls.find(([s]) => s.includes('WITH entries'))!;
    expect(sql).toContain('search_text ILIKE $5');
    expect(params[4]).toBe('%Haushalt%');
  });
});
