import {
  proposalSnapshot,
  type SiteFormField,
  type SiteFormProposalPage,
} from '@gruenerator/contracts';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const listSitesFor = vi.fn();
const readSiteDraft = vi.fn();
const query = vi.fn();
const logged = vi.fn();
const hideTraceContent = vi.fn();

vi.mock('./siteService.js', () => ({ listSitesFor }));
vi.mock('./siteDraftDoc.js', () => ({ readSiteDraft }));
vi.mock('../../database/services/PostgresService.js', () => ({
  getPostgresInstance: () => ({ query }),
}));
vi.mock('../../utils/logger.js', () => ({
  createLogger: () => ({ debug: logged, info: logged, warn: logged, error: logged }),
}));
vi.mock('../telemetry/langfuseTelemetry.js', () => ({ hideTraceContent }));

const { suggestFormFields } = await import('./siteFormSuggestions.js');

const ME = '11111111-1111-4111-8111-111111111111';
const THREAD = '22222222-2222-4222-8222-222222222222';

interface Values {
  site_title?: string;
  tagline?: string;
  contact_email?: string;
  contact_phone?: string;
  social_links?: Record<string, string>;
  profile_image?: string;
  address?: string;
}

function snapshotOf(values: Values) {
  const page: SiteFormProposalPage = {
    name: values.site_title ?? 'Kim Beispiel',
    tagline: values.tagline,
    email: values.contact_email,
    phone: values.contact_phone,
    socialLinks: values.social_links,
    image: values.profile_image,
    address: values.address,
  };
  return proposalSnapshot(
    { kind: 'card', page, suggestions: [] },
    { design: 'karte', suggestionIds: [] },
    'de-DE'
  );
}

interface FakeSite {
  id: string;
  draft?: Values;
  published?: Values;
  item?: Record<string, unknown>;
}

let sites: FakeSite[] = [];
let shared = false;

const rowOf = ({ id, draft = {}, published }: FakeSite) => ({
  id,
  user_id: ME,
  group_id: null,
  subdomain: id,
  site_title: draft.site_title ?? `Titel ${id}`,
  tagline: draft.tagline ?? null,
  contact_email: draft.contact_email ?? null,
  contact_phone: draft.contact_phone ?? null,
  contact_website: null,
  social_links: draft.social_links ?? null,
  profile_image: draft.profile_image ?? null,
  background_image: null,
  theme: null,
  accent_color: null,
  sections: draft.address
    ? { format: { kind: 'card', design: 'karte', address: draft.address }, pages: [] }
    : null,
  legal: null,
  meta_description: null,
  meta_keywords: null,
  moderation: 'ok',
  visit_count: 0,
  is_published: published !== undefined,
  published_snapshot: published ? snapshotOf(published) : null,
  created_at: '2026-10-01T10:00:00.000Z',
  updated_at: '2026-11-02T10:00:00.000Z',
  last_published: published ? '2026-10-12T10:00:00.000Z' : null,
});

const run = (over: Partial<Parameters<typeof suggestFormFields>[0]> = {}) =>
  suggestFormFields({
    userId: ME,
    threadId: THREAD,
    inProject: false,
    known: { name: 'Kim Beispiel' },
    findings: [],
    ...over,
  });

const picked = (suggestions: Awaited<ReturnType<typeof run>>) =>
  suggestions.map(({ field, value, preselected }) => ({ field, value, preselected }));

beforeEach(() => {
  vi.clearAllMocks();
  sites = [];
  shared = false;
  listSitesFor.mockImplementation(async () =>
    sites.map((site) => ({
      id: site.id,
      site_title: site.draft?.site_title ?? `Titel ${site.id}`,
      subdomain: site.id,
      is_creator: true,
      group: null,
      role: 'owner',
      ...site.item,
    }))
  );
  readSiteDraft.mockResolvedValue(null);
  query.mockImplementation(async (sql: string, params: unknown[]) => {
    if (sql.includes('AS shared')) return [{ shared }];
    if (sql.includes('FROM user_sites')) {
      const ids = params[0] as string[];
      return sites.filter((site) => ids.includes(site.id)).map(rowOf);
    }
    throw new Error('unexpected query');
  });
});

describe('suggestions from the person’s own sites', () => {
  it('reads the three latest sites the person created, never others or a project’s', async () => {
    sites = [
      { id: 'a', draft: { contact_email: 'fremd@example.org' }, item: { is_creator: false } },
      {
        id: 'b',
        draft: { contact_email: 'projekt@example.org' },
        item: { group: { id: 'g', name: 'P' } },
      },
      { id: 'c', draft: { tagline: 'Ratsmitglied' } },
      { id: 'd', draft: { contact_phone: '0170 1111111' } },
      { id: 'e', draft: { contact_email: 'kim@example.org' } },
      { id: 'f', draft: { social_links: { instagram: 'zuspaet' } } },
    ];

    expect(picked(await run())).toEqual([
      { field: 'funktion', value: 'Ratsmitglied', preselected: false },
      { field: 'telefon', value: '0170 1111111', preselected: false },
      { field: 'email', value: 'kim@example.org', preselected: false },
    ]);
    const rows = query.mock.calls.find(([sql]) => String(sql).includes('FROM user_sites'));
    expect(rows?.[1]).toEqual([['c', 'd', 'e'], ME]);
  });

  it('ticks what is published and leaves what is only in a draft', async () => {
    sites = [
      {
        id: 'a',
        draft: { contact_phone: '0170 2222222', contact_email: 'neu@example.org' },
        published: {
          contact_phone: '0170 2222222',
          address: 'Musterweg 1, Musterstadt',
          social_links: {
            instagram: 'https://instagram.com/kim.beispiel',
            website: 'https://example.org',
          },
          profile_image: '/api/share/abc123/preview',
        },
      },
    ];

    const result = await run();

    expect(picked(result)).toEqual([
      { field: 'telefon', value: '0170 2222222', preselected: true },
      { field: 'email', value: 'neu@example.org', preselected: false },
      { field: 'anschrift', value: 'Musterweg 1, Musterstadt', preselected: true },
      { field: 'foto', value: '/api/share/abc123/preview', preselected: true },
      { field: 'instagram', value: 'https://instagram.com/kim.beispiel', preselected: true },
    ]);
    expect(result[0]?.origin).toEqual({
      kind: 'site',
      label: 'Titel a',
      date: '2026-10-12T10:00:00.000Z',
    });
    expect(result[1]?.origin.date).toBe('2026-11-02T10:00:00.000Z');
    expect(new Set(result.map((s) => s.id)).size).toBe(result.length);
  });

  it('finds the page of the same name behind newer pages of others', async () => {
    const other = (id: string) => ({ id, draft: { site_title: 'Lena Probe', contact_phone: id } });
    const own = { site_title: 'Kim Beispiel', contact_phone: '0171 5' };
    sites = [other('1'), other('2'), other('3'), { id: 'kim', draft: own, published: own }];

    expect((await run())[0]).toMatchObject({
      field: 'telefon',
      value: '0171 5',
      preselected: true,
    });
  });

  it('offers no greeting of a website as the role', async () => {
    const greeting = 'Hallo, ich bin Kim Beispiel und setze mich für eine lebenswerte Region ein. ';
    sites = [{ id: 'a', draft: { tagline: greeting + greeting, contact_phone: '0170 1' } }];

    expect((await run()).map(({ field }) => field)).toEqual(['telefon']);
  });

  it('ticks nothing from a page of somebody else', async () => {
    sites = [
      { id: 'a', published: { site_title: 'Robin Beispiel', tagline: 'Rat' } },
      { id: 'b', published: { site_title: 'KIM BEISPIEL, Stadträtin', contact_phone: '0170 1' } },
    ];

    expect(picked(await run())).toEqual([
      { field: 'funktion', value: 'Rat', preselected: false },
      { field: 'telefon', value: '0170 1', preselected: true },
    ]);
  });

  it('reads the draft of the editor, not only the row', async () => {
    sites = [{ id: 'a', draft: { tagline: 'alt' } }];
    readSiteDraft.mockResolvedValue({
      tagline: 'Kreisvorstand',
      format: { kind: 'card', design: 'karte', address: 'Neuer Weg 2' },
    });

    expect(picked(await run())).toEqual([
      { field: 'funktion', value: 'Kreisvorstand', preselected: false },
      { field: 'anschrift', value: 'Neuer Weg 2', preselected: false },
    ]);
  });

  it('counts nothing as published on a site that is offline or moderated', async () => {
    sites = [{ id: 'a', draft: { tagline: 'Rat' }, published: { tagline: 'Rat' } }];
    query.mockImplementation(async (sql: string) =>
      sql.includes('AS shared') ? [{ shared }] : [{ ...rowOf(sites[0]!), moderation: 'hidden' }]
    );

    expect(picked(await run())).toEqual([{ field: 'funktion', value: 'Rat', preselected: false }]);
  });

  it('shows a value once and at most two values a field, only the first ticked', async () => {
    sites = [
      { id: 'a', published: { contact_email: 'eins@example.org' } },
      { id: 'b', published: { contact_email: 'eins@example.org', tagline: 'Rat' } },
      { id: 'c', published: { contact_email: 'zwei@example.org' } },
    ];
    readSiteDraft.mockImplementation(async (id: string) =>
      id === 'a' ? { contact_email: 'drei@example.org' } : null
    );

    expect(picked(await run())).toEqual([
      { field: 'funktion', value: 'Rat', preselected: true },
      { field: 'email', value: 'eins@example.org', preselected: true },
      { field: 'email', value: 'zwei@example.org', preselected: false },
    ]);
  });

  it('suggests nothing for a field the person filled in', async () => {
    sites = [
      {
        id: 'a',
        draft: {
          tagline: 'Rat',
          contact_email: 'alt@example.org',
          contact_phone: '0170 3333333',
          social_links: { instagram: 'alt', mastodon: '@kim@example.social' },
        },
      },
    ];

    const result = await run({
      known: {
        name: 'Kim',
        tagline: 'Sprecherin',
        phone: '0170 4444444',
        socialLinks: { instagram: 'neu' },
      },
    });

    expect(picked(result).map((s) => s.field)).toEqual(['email', 'mastodon']);
  });

  it('gives nothing in a project chat, without reading anything', async () => {
    sites = [{ id: 'a', draft: { tagline: 'Rat' } }];

    expect(await run({ inProject: true })).toEqual([]);
    expect(listSitesFor).not.toHaveBeenCalled();
    expect(query).not.toHaveBeenCalled();
  });

  it('gives nothing in a chat others can read, without reading sites', async () => {
    sites = [{ id: 'a', draft: { tagline: 'Rat' } }];
    shared = true;

    expect(await run()).toEqual([]);
    expect(listSitesFor).not.toHaveBeenCalled();
    expect(query).toHaveBeenCalledTimes(1);
  });

  it('needs no chat to read the person’s own sites', async () => {
    sites = [{ id: 'a', draft: { tagline: 'Rat' } }];

    expect(await run({ threadId: null })).toHaveLength(1);
    expect(query.mock.calls.every(([sql]) => !String(sql).includes('AS shared'))).toBe(true);
  });

  it('gives nothing when reading fails, and logs no value', async () => {
    listSitesFor.mockRejectedValue(new Error('Wert kim@example.org'));

    expect(await run()).toEqual([]);
    expect(logged).toHaveBeenCalled();
    expect(JSON.stringify(logged.mock.calls)).not.toContain('kim@example.org');
  });

  it('keeps the row’s values when the editor’s draft cannot be read', async () => {
    sites = [{ id: 'a', draft: { tagline: 'Rat' } }];
    readSiteDraft.mockRejectedValue(new Error('down'));

    expect(await run()).toHaveLength(1);
  });
});

const OLD = '33333333-3333-4333-8333-333333333333';
const OTHER = '44444444-4444-4444-8444-444444444444';

describe('details found in earlier chats', () => {
  const message = (content: string, threadId = OLD) => ({
    id: threadId,
    title: 'Pressemitteilung Radweg',
    updated_at: new Date('2026-10-12T10:00:00.000Z'),
    content,
  });

  let messages: ReturnType<typeof message>[] = [];
  let held = false;

  beforeEach(() => {
    messages = [];
    held = false;
    const ownSites = query.getMockImplementation()!;
    query.mockImplementation(async (sql: string, params: unknown[]) => {
      if (sql.includes('AS held')) return [{ held }];
      if (sql.startsWith('UPDATE chat_threads')) return [];
      if (sql.includes('JOIN chat_messages')) {
        const ids = params[0] as string[];
        return messages.filter((m) => ids.includes(m.id));
      }
      return ownSites(sql, params);
    });
  });

  const found = (field: SiteFormField, value: string, threadId = OLD) =>
    run({ findings: [{ field, value, threadId }] });

  it('suggests a value the chat holds word for word, with title and date, never ticked', async () => {
    messages = [message('Erreichbar unter kim@example.org. Danke!')];

    expect(await found('email', 'kim@example.org')).toEqual([
      {
        id: 'vorschlag-1',
        field: 'email',
        value: 'kim@example.org',
        origin: {
          kind: 'chat',
          label: 'Pressemitteilung Radweg',
          date: '2026-10-12T10:00:00.000Z',
        },
        preselected: false,
      },
    ]);
  });

  it.each([
    ['email', 'kim@example.org', 'Schreib an akim@example.org'],
    ['email', 'kim@example.org', 'Schreib an von.kim@example.org'],
    ['email', 'kim@example.org', 'Schreib an kim@example.organisation'],
    ['funktion', 'Kreisvorsitzende', 'Sie war Ex-Kreisvorsitzende'],
    ['email', 'kim@example.org', 'Keine Adresse hier'],
  ] as const)(
    'drops a %s the chat does not hold as such: %s in „%s“',
    async (field, value, text) => {
      messages = [message(text)];

      expect(await found(field, value)).toEqual([]);
    }
  );

  it.each([
    ['0170 1234567', 'Ruf an: 0170/123-45 67.'],
    ['+49 170 1234567', 'Mobil 0170 1234567'],
    ['0664 1234567', 'Mobil +43 664 1234567, gern abends'],
  ])('reads the number %s as the one in „%s“', async (value, text) => {
    messages = [message(text)];

    expect(await found('telefon', value)).toHaveLength(1);
  });

  it.each([
    ['0170 1234576', 'Mobil 0170 1234567'],
    ['0170 123456', 'Mobil 0170 1234567'],
    ['170 1234567', 'Mobil 0170 1234567'],
  ])('drops the number %s against „%s“', async (value, text) => {
    messages = [message(text)];

    expect(await found('telefon', value)).toEqual([]);
  });

  it('takes a number as the chat wrote it', async () => {
    messages = [message('Mobil: 0170/1234567')];

    expect((await found('telefon', '+49 170 1234567'))[0]?.value).toBe('0170/1234567');
  });

  it('does not join two messages into one value', async () => {
    messages = [message('Mobil 0170'), message('1234567')];

    expect(await found('telefon', '0170 1234567')).toEqual([]);
  });

  it('asks only for the person’s own chats that are neither deleted, temporary nor a project’s', async () => {
    await found('email', 'kim@example.org');

    const [sql, params] = query.mock.calls.find(([s]) => String(s).includes('JOIN chat_messages'))!;
    expect(params).toEqual([[OLD], ME]);
    expect(sql).toContain('t.user_id::text = $2');
    expect(sql).toContain('t.deleted_at IS NULL');
    expect(sql).toContain('t.is_temporary = false');
    expect(sql).toContain("COALESCE(t.status, 'regular') = 'regular'");
    expect(sql).toContain('group_content_shares');
    expect(sql).toContain("m.role = 'assistant' OR m.user_id::text = $2");
  });

  it('drops a finding whose chat the query leaves out', async () => {
    messages = [message('kim@example.org', OTHER)];

    expect(await found('email', 'kim@example.org')).toEqual([]);
  });

  it('ignores a chat id that is none, a photo and a filled field', async () => {
    messages = [message('kim@example.org /api/share/abc/preview')];

    const result = await run({
      known: { name: 'Kim', email: 'schon@example.org' },
      findings: [
        { field: 'foto', value: '/api/share/abc/preview', threadId: OLD },
        { field: 'email', value: 'kim@example.org', threadId: OLD },
        { field: 'telefon', value: '0170 1234567', threadId: 'letzte Woche' },
      ],
    });

    expect(result).toEqual([]);
    expect(query.mock.calls.every(([s]) => !String(s).includes('JOIN chat_messages'))).toBe(true);
  });

  it('puts a value of an own site before the same one from a chat', async () => {
    sites = [{ id: 'a', draft: { contact_email: 'kim@example.org' } }];
    messages = [message('kim@example.org oder buero@example.org')];

    const result = await run({
      findings: ['kim@example.org', 'buero@example.org'].map((value) => ({
        field: 'email' as const,
        value,
        threadId: OLD,
      })),
    });

    expect(result.map((s) => [s.value, s.origin.kind])).toEqual([
      ['kim@example.org', 'site'],
      ['buero@example.org', 'chat'],
    ]);
  });

  it('marks this chat as private before it reads a private one', async () => {
    held = true;
    messages = [message('kim@example.org')];

    await found('email', 'kim@example.org');

    const order = query.mock.calls.map(([s]) => String(s));
    const mark = order.findIndex((s) => s.startsWith('UPDATE chat_threads'));
    expect(mark).toBeGreaterThan(-1);
    expect(mark).toBeLessThan(order.findIndex((s) => s.includes('JOIN chat_messages')));
    expect(query.mock.calls[mark]?.[1]).toEqual([THREAD]);
    expect(hideTraceContent).toHaveBeenCalled();
  });

  it('reads nothing when this chat cannot be marked', async () => {
    held = true;
    messages = [message('kim@example.org')];
    const answer = query.getMockImplementation()!;
    query.mockImplementation(async (sql: string, params: unknown[]) => {
      if (sql.startsWith('UPDATE chat_threads')) throw new Error('down');
      return answer(sql, params);
    });

    expect(await found('email', 'kim@example.org')).toEqual([]);
    expect(query.mock.calls.every(([s]) => !String(s).includes('JOIN chat_messages'))).toBe(true);
  });

  it('leaves an open chat open', async () => {
    messages = [message('kim@example.org')];

    await found('email', 'kim@example.org');

    expect(hideTraceContent).not.toHaveBeenCalled();
  });

  it('reads no earlier chat without a chat of its own, in a project or in a shared one', async () => {
    messages = [message('kim@example.org')];
    const findings = [{ field: 'email' as const, value: 'kim@example.org', threadId: OLD }];

    expect(await run({ threadId: null, findings })).toEqual([]);
    expect(await run({ inProject: true, findings })).toEqual([]);
    shared = true;
    expect(await run({ findings })).toEqual([]);
    expect(query.mock.calls.every(([s]) => !String(s).includes('JOIN chat_messages'))).toBe(true);
  });

  it('logs no value', async () => {
    messages = [message('kim@example.org 0170 1234567')];
    await found('email', 'kim@example.org');
    query.mockRejectedValue(new Error('invalid input: kim@example.org'));
    await found('email', 'kim@example.org');

    expect(logged).toHaveBeenCalled();
    expect(JSON.stringify(logged.mock.calls)).not.toContain('kim@example.org');
  });
});
