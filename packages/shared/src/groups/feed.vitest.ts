import { describe, expect, it } from 'vitest';

import {
  austauschItems,
  hasAustauschContent,
  filterGroupFeed,
  feedItemDisplayKind,
  groupFeedByKind,
  postTitle,
  projectAreaOf,
  toGroupFeedItems,
} from './feed.js';

const share = (over: Record<string, unknown> = {}) => ({
  shareId: 's',
  note: null,
  pinnedAt: null,
  pinnedByName: null,
  commentCount: 0,
  reactions: [],
  ...over,
});

const content = {
  collaborative_documents: [
    {
      id: 'd1',
      title: 'Pressemitteilung',
      document_subtype: 'docs',
      shared_at: '2026-09-24T10:00:00Z',
      group_permissions: { read: true, write: true },
      share: share({ shareId: 'sd1', note: 'Bitte gegenlesen', commentCount: 2 }),
    },
    {
      id: 'b1',
      title: 'Wahlkampf',
      document_subtype: 'boards',
      shared_at: '2026-09-15T10:00:00Z',
      share: share(),
    },
    {
      id: 'c1',
      title: 'Kachel',
      document_subtype: 'canvas',
      thumbnail_url: 'https://x/t.png',
      shared_at: '2026-09-19T10:00:00Z',
    },
  ],
  canvas_templates: [
    {
      id: 't1',
      title: 'Glückwunsch',
      shared_at: '2026-09-01T10:00:00Z',
      share: share({ pinnedAt: '2026-09-27T08:00:00Z', pinnedByName: 'Moritz' }),
    },
  ],
  generators: [
    {
      id: 'g1',
      name: 'klima',
      title: null,
      slug: 'klima-tipps',
      shared_at: '2026-09-11T10:00:00Z',
    },
  ],
  notebooks: [
    {
      id: 'n1',
      name: 'KommunalWiki',
      slug_suffix: 'Ab3xK9',
      shared_at: '2026-08-12T10:00:00Z',
      share: share({ pinnedAt: '2026-09-20T08:00:00Z' }),
    },
  ],
  system_notebooks: [{ id: 'bundestag', system: true, shared_at: '2026-08-01T10:00:00Z' }],
  texts: [{ id: 'x1', title: 'Rede', word_count: 420, shared_at: '2026-07-01T10:00:00Z' }],
};

describe('toGroupFeedItems', () => {
  const items = toGroupFeedItems(content as never, {
    systemNotebookTitle: (id) => (id === 'bundestag' ? 'Bundestag' : null),
  });

  it('maps every bucket to its kind and content type', () => {
    const byKey = Object.fromEntries(items.map((i) => [i.key, [i.kind, i.title]]));
    expect(byKey).toEqual({
      'collaborative_documents:d1': ['doc', 'Pressemitteilung'],
      'collaborative_documents:b1': ['board', 'Wahlkampf'],
      'collaborative_documents:c1': ['sharepic', 'Kachel'],
      'canvas_template:t1': ['sharepic-template', 'Glückwunsch'],
      'custom_generators:g1': ['generator', 'klima'],
      'notebook_collections:n1': ['notebook', 'KommunalWiki'],
      'system_notebooks:bundestag': ['notebook', 'Bundestag'],
      'user_documents:x1': ['text', 'Rede'],
    });
  });

  it('puts pinned first (latest pin on top), then newest share', () => {
    expect(items.map((i) => i.id)).toEqual(['t1', 'n1', 'd1', 'c1', 'b1', 'g1', 'bundestag', 'x1']);
  });

  it('parses share meta and drops malformed or missing meta to null', () => {
    const d1 = items.find((i) => i.id === 'd1');
    expect(d1?.share).toMatchObject({ shareId: 'sd1', note: 'Bitte gegenlesen', commentCount: 2 });
    expect(items.find((i) => i.id === 'c1')?.share).toBeNull();
    expect(items.find((i) => i.id === 'c1')?.thumbnailUrl).toBe('https://x/t.png');
    expect(items.find((i) => i.id === 'g1')?.slug).toBe('klima-tipps');
    expect(items.find((i) => i.id === 'x1')?.excerpt).toBe('420 Wörter');
  });

  it('reads the members’ role on documents, and has none elsewhere', () => {
    expect(items.find((i) => i.id === 'd1')?.projectWrite).toBe(true);
    // No group_permissions on the board row: reading only.
    expect(items.find((i) => i.id === 'b1')?.projectWrite).toBe(false);
    expect(items.find((i) => i.id === 'g1')?.projectWrite).toBeNull();
  });

  it('returns an empty list for missing content', () => {
    expect(toGroupFeedItems(null)).toEqual([]);
  });

  it('groups by kind in registry order and filters by title or note', () => {
    expect(groupFeedByKind(items).map((s) => s.id)).toEqual([
      'sharepic-template',
      'sharepic',
      'doc',
      'board',
      'generator',
      'notebook',
      'text',
    ]);
    expect(filterGroupFeed(items, 'GEGENLESEN').map((i) => i.id)).toEqual(['d1']);
    expect(filterGroupFeed(items, '  ')).toHaveLength(items.length);
  });
});

describe('personInitials / formatFeedDate', () => {
  it('builds initials from first and last name part', async () => {
    const { personInitials } = await import('./feed.js');
    expect(personInitials('Moritz Wächter')).toBe('MW');
    expect(personInitials('Aileen de la Lorenz')).toBe('AL');
    expect(personInitials('  ')).toBe('?');
    expect(personInitials(null)).toBe('?');
  });

  it('formats dates in German and tolerates garbage', async () => {
    const { formatFeedDate } = await import('./feed.js');
    expect(formatFeedDate('2026-09-27T10:00:00Z')).toBe('Sonntag, 27. September');
    expect(formatFeedDate('nope')).toBe('');
    expect(formatFeedDate(null)).toBe('');
  });
});

describe('toGroupFeedItems — Beiträge', () => {
  const post = (over: Record<string, unknown> = {}) => ({
    id: 'p1',
    body: '',
    author_id: 'u1',
    created_at: '2026-09-26T10:00:00Z',
    edited_at: null,
    files: [],
    shared_at: '2026-09-26T10:00:00Z',
    shared_by_name: 'Jana',
    shared_by_id: 'u1',
    share: share({ shareId: 'sp1' }),
    ...over,
  });

  it('titles a post by its first line and splits images from other files', () => {
    const [item] = toGroupFeedItems({
      group_posts: [
        post({
          body: 'Infostand Samstag\nWer hilft mit?',
          files: [
            { id: 'f1', file_name: 'foto.jpg', mime_type: 'image/jpeg', size_bytes: 1 },
            { id: 'f2', file_name: 'Plan.pdf', mime_type: 'application/pdf', size_bytes: 2 },
          ],
        }),
      ],
    });
    expect(item).toMatchObject({
      key: 'group_post:p1',
      kind: 'post',
      contentType: 'group_post',
      title: 'Infostand Samstag',
      sharedByName: 'Jana',
      sharedById: 'u1',
      post: { body: 'Infostand Samstag\nWer hilft mit?', authorId: 'u1' },
    });
    expect(item?.post?.files.map((f) => f.isImage)).toEqual([true, false]);
  });

  it('falls back to the first file name for a post without text', () => {
    const [item] = toGroupFeedItems({
      group_posts: [
        post({
          files: [
            { id: 'f1', file_name: 'Protokoll.pdf', mime_type: 'application/pdf', size_bytes: 1 },
          ],
        }),
      ],
    });
    expect(item?.title).toBe('Protokoll.pdf');
  });

  it('finds a post by its text and by a file name', () => {
    const items = toGroupFeedItems({
      group_posts: [
        post({
          body: 'Wer hilft beim Infostand?',
          files: [{ id: 'f1', file_name: 'Haushalt.xlsx', mime_type: 'x', size_bytes: 1 }],
        }),
      ],
    });
    expect(filterGroupFeed(items, 'infostand')).toHaveLength(1);
    expect(filterGroupFeed(items, 'haushalt')).toHaveLength(1);
    expect(filterGroupFeed(items, 'kreistag')).toHaveLength(0);
  });

  it('sorts posts among shares by date, pinned first', () => {
    const items = toGroupFeedItems({ ...content, group_posts: [post()] } as never);
    // Zwei angeheftete Freigaben stehen oben, dann der neueste Eintrag.
    expect(items.slice(0, 3).map((i) => i.key)).toEqual([
      'canvas_template:t1',
      expect.any(String),
      'group_post:p1',
    ]);
    expect(items[1]?.share?.pinnedAt).toBeTruthy();
  });
});

/**
 * A user agent's identifier is unique only per owner: a colleague's shared
 * agent can carry the same one as the viewer's own. The feed links it by its
 * row uuid, which web and mobile both resolve to exactly that agent.
 */
describe('toGroupFeedItems — user agents', () => {
  it('links a shared user agent by its row id, not its identifier', () => {
    const [item] = toGroupFeedItems({
      user_agents: [
        {
          id: '44444444-4444-4444-8444-444444444444',
          identifier: 'presse',
          title: 'Presse aus Köln',
          shared_at: '2026-09-20T10:00:00Z',
        },
      ],
    } as never);
    expect(item).toMatchObject({ kind: 'agent', slug: '44444444-4444-4444-8444-444444444444' });
  });
});

describe('toGroupFeedItems — recipes', () => {
  it('lists a shared recipe as its own kind, linked by its mention', () => {
    const items = toGroupFeedItems({
      recipes: [
        {
          id: '55555555-5555-4555-8555-555555555555',
          mention: 'ov-einladung',
          title: 'OV-Einladung',
          description: 'Einladung zur Ortsversammlung',
          shared_at: '2026-11-11T10:00:00Z',
        },
      ],
    });
    expect(items).toEqual([
      expect.objectContaining({
        key: 'user_text_forms:55555555-5555-4555-8555-555555555555',
        contentType: 'user_text_forms',
        kind: 'recipe',
        title: 'OV-Einladung',
        excerpt: 'Einladung zur Ortsversammlung',
        slug: 'ov-einladung',
      }),
    ]);
    expect(groupFeedByKind(items).map((s) => s.plural)).toEqual(['Rezepte']);
  });

  it('lists a shared system recipe as a recipe, keyed by its mention', () => {
    const items = toGroupFeedItems({
      system_recipes: [
        {
          id: 'wahlpruefstein-berlin',
          mention: 'wahlpruefstein-berlin',
          title: 'Wahlprüfsteine Berlin',
          description: 'Fragenkataloge für die Grünen Berlin',
          system: true,
          shared_at: '2026-11-24T10:00:00Z',
        },
      ],
    });
    expect(items).toEqual([
      expect.objectContaining({
        key: 'system_recipes:wahlpruefstein-berlin',
        contentType: 'system_recipes',
        kind: 'recipe',
        slug: 'wahlpruefstein-berlin',
      }),
    ]);
  });
});

describe('toGroupFeedItems — Terminumfragen', () => {
  it('carries the link token as the slug', () => {
    const [item] = toGroupFeedItems({
      schedule_polls: [
        { id: 'p1', title: 'Vorstand', share_token: 'abc', shared_at: '2026-09-11T10:00:00Z' },
      ],
    });
    expect(item).toMatchObject({ kind: 'schedule-poll', title: 'Vorstand', slug: 'abc' });
    expect(projectAreaOf(item)).toBe('office');
  });
});

describe('austauschItems', () => {
  const items = toGroupFeedItems({
    group_posts: [
      {
        id: 'p1',
        body: 'Hallo',
        author_id: 'u1',
        created_at: '2026-11-12T10:00:00Z',
        edited_at: null,
        files: [],
        shared_at: '2026-11-12T10:00:00Z',
        share: share({ shareId: 'sp1' }),
      },
    ],
    collaborative_documents: [
      {
        id: 'plain',
        title: 'Still',
        document_subtype: 'docs',
        share: share({ shareId: 's-plain' }),
      },
      {
        id: 'noted',
        title: 'Notiz',
        document_subtype: 'docs',
        share: share({ shareId: 's-note', note: 'Hi' }),
      },
      {
        id: 'talk',
        title: 'Kommentar',
        document_subtype: 'docs',
        share: share({ shareId: 's-talk', commentCount: 1 }),
      },
      {
        id: 'react',
        title: 'Reaktion',
        document_subtype: 'docs',
        share: share({
          shareId: 's-react',
          reactions: [{ emoji: '👍', count: 1, reacted: false }],
        }),
      },
      {
        id: 'pin',
        title: 'Pin',
        document_subtype: 'docs',
        share: share({ shareId: 's-pin', pinnedAt: '2026-11-01T00:00:00Z' }),
      },
      {
        id: 'disc',
        title: 'Besprochen',
        document_subtype: 'docs',
        share: share({ shareId: 's-disc' }),
      },
      { id: 'foc', title: 'Fokus', document_subtype: 'docs', share: share({ shareId: 's-foc' }) },
    ],
  });

  it('keeps talked-about items and leaves plain knowledge out', () => {
    const titles = austauschItems(items, new Set(), null).map((i) => i.title);
    expect(titles).toEqual(
      expect.arrayContaining(['Hallo', 'Notiz', 'Kommentar', 'Reaktion', 'Pin'])
    );
    expect(titles).not.toContain('Still');
    expect(titles).not.toContain('Besprochen');
    expect(titles).not.toContain('Fokus');
  });

  it('adds discussed and focused shares', () => {
    const titles = austauschItems(items, new Set(['s-disc']), 's-foc').map((i) => i.title);
    expect(titles).toEqual(expect.arrayContaining(['Besprochen', 'Fokus']));
    expect(titles).not.toContain('Still');
  });
});

describe('hasAustauschContent', () => {
  const plain = toGroupFeedItems({
    collaborative_documents: [
      { id: 'd', title: 'Still', document_subtype: 'docs', share: share({ shareId: 's1' }) },
    ],
  });
  const talked = toGroupFeedItems({
    collaborative_documents: [
      {
        id: 'd',
        title: 'Notiz',
        document_subtype: 'docs',
        share: share({ shareId: 's2', note: 'Hi' }),
      },
    ],
  });

  it('is true once a talked-about item exists', () => {
    expect(hasAustauschContent(talked)).toBe(true);
  });

  it('is false for an empty feed or plain knowledge only', () => {
    expect(hasAustauschContent([])).toBe(false);
    expect(hasAustauschContent(plain)).toBe(false);
  });
});

describe('postTitle', () => {
  it('shows mentions as plain names, not as stored tokens', () => {
    expect(
      postTitle('Hallo @[Lena Hoffmann](user:00000000-0000-4000-a000-0000000000b2) kannst du?', [])
    ).toBe('Hallo @Lena Hoffmann kannst du?');
  });
});

describe('Office / Studio', () => {
  const doc = (id: string, subtype: string, extra: Record<string, unknown> = {}) => ({
    id,
    title: id,
    document_subtype: subtype,
    shared_at: '2026-09-24T10:00:00Z',
    ...extra,
  });
  const items = toGroupFeedItems({
    collaborative_documents: [
      doc('pdf1', 'pdf'),
      doc('vid1', 'video', { video_slug_suffix: 'Ab3xK9' }),
      doc('vid2', 'video'),
      doc('deck', 'canvas', { format: 'slide-16-9' }),
      doc('pic', 'canvas', { format: 'post-square' }),
      doc('pic-old', 'canvas'),
      doc('t', 'docs'),
    ],
    documents: [{ id: 'f1', title: 'Datei', shared_at: '2026-09-01T10:00:00Z' }],
  } as never);
  const byId = (id: string) => items.find((i) => i.id === id)!;

  it('gives PDFs and videos their own kinds, with the video slug', () => {
    expect(byId('pdf1').kind).toBe('pdf');
    expect(byId('vid1').kind).toBe('video');
    expect(byId('vid1').slug).toBe('vid1-Ab3xK9');
    expect(byId('vid2').slug).toBeNull();
  });

  it('tells slide decks from sharepics by the canvas format', () => {
    expect(byId('deck').kind).toBe('sharepic');
    expect(byId('deck').format).toBe('slide-16-9');
    expect(feedItemDisplayKind(byId('deck'))).toBe('pres');
    expect(feedItemDisplayKind(byId('pic'))).toBe('sharepic');
    expect(feedItemDisplayKind(byId('pic-old'))).toBe('sharepic');
  });

  it('assigns every item to office, studio or context', () => {
    expect(projectAreaOf(byId('t'))).toBe('office');
    expect(projectAreaOf(byId('pdf1'))).toBe('office');
    expect(projectAreaOf(byId('deck'))).toBe('office');
    expect(projectAreaOf(byId('pic'))).toBe('studio');
    expect(projectAreaOf(byId('vid1'))).toBe('studio');
    expect(projectAreaOf(byId('f1'))).toBe('context');
  });
});

describe('tile previews', () => {
  it('passes a doc excerpt and a board abstract through, and nothing else', () => {
    const preview = { columns: [{ name: 'Offen', count: 2 }], notes: [] };
    const out = toGroupFeedItems({
      collaborative_documents: [
        { id: 'd', title: 'Doc', document_subtype: 'docs', preview_content: '<h1>Kopf</h1>' },
        {
          id: 'b',
          title: 'Board',
          document_subtype: 'boards',
          board_type: 'whiteboard',
          board_preview: preview,
        },
        { id: 'k', title: 'Kaputt', document_subtype: 'boards', board_preview: { columns: 'x' } },
      ],
    } as never);
    const byId = Object.fromEntries(out.map((i) => [i.id, i]));
    expect(byId.d?.previewContent).toBe('<h1>Kopf</h1>');
    expect(byId.d?.boardPreview).toBeUndefined();
    expect(byId.b?.boardPreview).toEqual({ boardType: 'whiteboard', preview });
    // A malformed abstract degrades to an empty kanban plate, not a crash.
    expect(byId.k?.boardPreview).toEqual({ boardType: 'kanban', preview: null });
  });
});
