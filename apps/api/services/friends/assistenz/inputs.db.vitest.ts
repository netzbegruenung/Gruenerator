/**
 * Was das Tagesbriefing liest, gegen ein echtes PostgreSQL: nur der eigene
 * Zugriff der Person, nur Eingeschaltetes, Neuigkeiten seit dem letzten
 * Briefing. Boards, Kalender, Lage und Gedächtnis sind gemockt.
 *
 * Läuft nur mit `MIGRATIONS_TEST_DATABASE_URL` (CI-Job „Tests").
 */
import { randomUUID } from 'node:crypto';

import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { runMigrations } from '../../../database/services/PostgresService/migrations.js';

import type { FriendProfile } from '../friendProfile.js';

const url = process.env.MIGRATIONS_TEST_DATABASE_URL;
let pool: pg.Pool;

const adapter = {
  get pool() {
    return pool;
  },
  ensureInitialized: async () => {},
  query: async (text: string, params?: unknown[]): Promise<unknown[]> =>
    (await pool.query<Record<string, unknown>>(text, params)).rows,
  queryOne: async (text: string, params?: unknown[]): Promise<unknown> =>
    (await pool.query<Record<string, unknown>>(text, params)).rows[0] ?? null,
};

vi.mock(
  '../../../database/services/PostgresService/PostgresService.js',
  async (importOriginal) => ({
    ...(await importOriginal<object>()),
    getPostgresInstance: () => adapter,
  })
);
const listMyOpenCards = vi.fn();
vi.mock('../../boards/myOpenCards.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  listMyOpenCards,
}));
const listConnections = vi.fn();
const getConnection = vi.fn();
vi.mock('../../connections/ConnectionService.js', () => ({
  ConnectionService: { listConnections, getConnection },
}));
const readCalendar = vi.fn();
vi.mock('../../connections/calendar.js', () => ({ readCalendar }));
const getLagebild = vi.fn();
vi.mock('../../briefing/lagebild.js', () => ({ getLagebild }));
vi.mock('../../briefing/partyNews.js', () => ({ getRecentPartyNews: vi.fn(async () => []) }));
vi.mock('../friendInputs.js', () => ({ loadMemoryLines: vi.fn(async () => '') }));
const loadSubscriptions = vi.fn();
vi.mock('../../calendar/ics/subscriptions.js', () => ({ loadSubscriptions }));

const { collectBriefingInputs } = await import('./inputs.js');
const { FRIEND_PREF_DEFAULTS } = await import('../friendPrefs.js');
const { createEvent } = await import('../../calendar/events/eventRepository.js');

const NOW = new Date('2027-01-07T06:30:00Z');
const DAY = '2027-01-07';
const ME = randomUUID();
const ALEX = randomUUID();
const PROJECT = randomUUID();
const LEFT = randomUUID();
let system: string;

const PROFILE: FriendProfile = {
  firstName: 'Kim',
  locale: 'de-DE',
  enabled: true,
  hasConsent: true,
  roles: [],
  mayUseCalendar: false,
};

const collect = (
  over: Partial<(typeof FRIEND_PREF_DEFAULTS)['assistenz']> = {},
  profile: FriendProfile = PROFILE
) =>
  collectBriefingInputs({
    userId: ME,
    profile,
    prefs: { ...FRIEND_PREF_DEFAULTS.assistenz, ...over },
    day: DAY,
    now: NOW,
  });

const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86_400_000).toISOString();

async function post(group: string, author: string, age: number): Promise<string> {
  const id = randomUUID();
  await pool.query(
    `INSERT INTO group_posts (id, group_id, author_id, body, created_at)
     VALUES ($1, $2, $3, 'Hallo', $4)`,
    [id, group, author, daysAgo(age)]
  );
  await pool.query(
    `INSERT INTO group_content_shares (group_id, shared_by_user_id, content_type, content_id)
     VALUES ($1, $2, 'group_post', $3)`,
    [group, author, id]
  );
  return `post:${id}`;
}

const run = (day: string, seen: string[] = []) =>
  pool.query(
    `INSERT INTO friend_runs (user_id, friend_id, day, outcome, seen)
     VALUES ($1, 'assistenz', $2, 'posted', $3)`,
    [ME, day, JSON.stringify(seen)]
  );

const keys = async () => (await collect()).projectNews.map((n) => n.key);

describe.skipIf(!url)('Tagesbriefing: Eingaben', () => {
  const dbName = `briefinginputs_${randomUUID().replace(/-/g, '')}`;
  const admin = new pg.Pool({ connectionString: url });

  beforeAll(async () => {
    await admin.query(`CREATE DATABASE ${dbName}`);
    const target = new URL(url!);
    target.pathname = `/${dbName}`;
    pool = new pg.Pool({ connectionString: target.toString() });
    expect(await runMigrations(pool)).toBe(true);
    for (const [id, name] of [
      [ME, 'Kim'],
      [ALEX, 'Alex'],
    ]) {
      await pool.query(`INSERT INTO profiles (id, display_name) VALUES ($1, $2)`, [id, name]);
    }
    const existing = await pool.query<{ id: string }>(`SELECT id FROM groups WHERE is_system`);
    system = existing.rows[0]?.id ?? randomUUID();
    if (existing.rows.length === 0) {
      await pool.query(`INSERT INTO groups (id, name, is_system) VALUES ($1, 'Grünerator', true)`, [
        system,
      ]);
    }
    await pool.query(`INSERT INTO groups (id, name) VALUES ($1, 'Haushalt 2027'), ($2, 'Alt')`, [
      PROJECT,
      LEFT,
    ]);
    await pool.query(
      `INSERT INTO group_memberships (group_id, user_id, role, is_active)
       VALUES ($1, $4, 'member', true), ($2, $4, 'member', false), ($3, $4, 'member', true)
       ON CONFLICT (group_id, user_id) DO UPDATE SET is_active = EXCLUDED.is_active`,
      [PROJECT, LEFT, system, ME]
    );
  });

  afterAll(async () => {
    await pool?.end();
    await admin.query(`DROP DATABASE IF EXISTS ${dbName}`);
    await admin.end();
  });

  beforeEach(async () => {
    await pool.query(`DELETE FROM group_posts`);
    await pool.query(`DELETE FROM group_content_shares`);
    await pool.query(`DELETE FROM friend_runs`);
    await pool.query(`DELETE FROM chat_threads`);
    await pool.query(`DELETE FROM calendar_events`);
    await pool.query(`DELETE FROM schedule_polls`);
    vi.clearAllMocks();
    loadSubscriptions.mockResolvedValue({ entries: [], subscriptions: [] });
    listMyOpenCards.mockResolvedValue([]);
    listConnections.mockResolvedValue([{ provider: 'google-calendar', connected: true }]);
    getConnection.mockResolvedValue({ accessToken: 't' });
    readCalendar.mockResolvedValue({ events: [], free: [] });
    getLagebild.mockResolvedValue(null);
  });

  it('liest Beiträge aus allen aktiven Projekten außer dem System-Projekt', async () => {
    const mine = await post(PROJECT, ALEX, 1);
    await post(PROJECT, ME, 1);
    await post(LEFT, ALEX, 1);
    await post(system, ALEX, 1);
    const inputs = await collect();
    expect(inputs.projectNews).toEqual([
      {
        key: mine,
        text: 'Beitrag von Alex in „Haushalt 2027“',
        url: expect.stringContaining(`/projekte/${PROJECT}?beitrag=`),
      },
    ]);
  });

  it('lässt archivierte Projekte aus', async () => {
    await post(PROJECT, ALEX, 1);
    await pool.query(`UPDATE groups SET archived_at = NOW() WHERE id = $1`, [PROJECT]);
    try {
      expect(await keys()).toEqual([]);
    } finally {
      await pool.query(`UPDATE groups SET archived_at = NULL WHERE id = $1`, [PROJECT]);
    }
  });

  // Review Focus 3
  it('reicht mit Neuigkeiten bis zum letzten Briefing zurück', async () => {
    const six = await post(PROJECT, ALEX, 6);
    const two = await post(PROJECT, ALEX, 2);
    const thirteen = await post(PROJECT, ALEX, 13);
    await post(PROJECT, ALEX, 15);
    // Ohne Briefing davor und nach dem gestrigen: mindestens 3 Tage.
    expect(await keys()).toEqual([two]);
    await run('2027-01-06');
    expect(await keys()).toEqual([two]);
    await pool.query(`DELETE FROM friend_runs`);
    await run('2026-12-31');
    expect(await keys()).toEqual([two, six]);
    await pool.query(`DELETE FROM friend_runs`);
    await run('2026-12-01');
    expect(await keys()).toEqual([two, six, thirteen]);
  });

  it('legt schon Gezeigtes nicht noch einmal vor und zählt die Karten mit', async () => {
    const shown = await post(PROJECT, ALEX, 1);
    getLagebild.mockResolvedValue({
      locale: 'de',
      generatedAt: NOW.toISOString(),
      items: ['https://a.example/1', 'https://a.example/2'].map((u) => ({
        kind: 'welt',
        topic: null,
        text: 'x',
        url: u,
        source: 'x',
      })),
    });
    await run('2027-01-05', [shown, 'news:https://a.example/1', 'stand:karte:b1:k1']);
    await run('2027-01-06', ['stand:karte:b1:k1', 'frage:karte:b1:k1']);
    const inputs = await collect();
    expect(inputs.projectNews).toEqual([]);
    expect(inputs.lagebild?.items.map((i) => i.url)).toEqual(['https://a.example/2']);
    expect(inputs.cardHistory.get('b1:k1')).toEqual({ shown: 2, lastAsked: '2027-01-06' });
  });

  it('liest nur, was eingeschaltet ist', async () => {
    await post(PROJECT, ALEX, 1);
    const off = await collect({
      readBoards: false,
      readCalendar: false,
      lagebild: false,
      partyNews: false,
      recap: false,
    });
    expect(off).toMatchObject({
      cards: null,
      events: null,
      unreadable: [],
      projectNews: [],
      lagebild: null,
      partyNews: [],
      recent: [],
      recapOn: false,
    });
    expect(listMyOpenCards).not.toHaveBeenCalled();
    expect(listConnections).not.toHaveBeenCalled();
    expect(getLagebild).not.toHaveBeenCalled();
  });

  it('meldet Boards und Kalender, die eingeschaltet, aber nicht lesbar sind', async () => {
    listMyOpenCards.mockRejectedValue(new Error('boom'));
    readCalendar.mockRejectedValue(new Error('boom'));
    const inputs = await collect({ readCalendar: true });
    expect(inputs).toMatchObject({ cards: null, events: null, unreadable: ['boards', 'kalender'] });
  });

  it('behält, was von den Boards lesbar war, und meldet den Rest', async () => {
    listMyOpenCards.mockImplementation(
      async (_user: string, opts: { onBoardError: () => void }) => {
        opts.onBoardError();
        return [{ boardId: 'b1', boardTitle: 'B', cardId: 'k', title: 'T', dueDate: null }];
      }
    );
    const inputs = await collect();
    expect(inputs.cards).toHaveLength(1);
    expect(inputs.unreadable).toEqual(['boards']);
  });

  it('nimmt Termine von jetzt bis Ende morgen in Berliner Zeit', async () => {
    const at = (id: string, start: string, allDay = false, end = start) => ({
      id,
      title: id,
      start,
      end,
      allDay,
    });
    readCalendar.mockResolvedValue({
      events: [
        at('morgen', '2027-01-08T09:00:00Z'),
        at('heute', '2027-01-07T17:00:00Z'),
        at('nachts', '2027-01-06T21:00:00Z', false, '2027-01-07T08:00:00Z'),
        at('ganz', '2027-01-07', true, '2027-01-08'),
        at('gestern', '2027-01-06', true, '2027-01-07'),
        at('später', '2027-01-09T09:00:00Z'),
      ],
      free: [],
    });
    const inputs = await collect({ readCalendar: true });
    expect(inputs.events).toEqual([
      { title: 'nachts', day: '2027-01-07', clock: null, running: true },
      { title: 'ganz', day: '2027-01-07', clock: null },
      { title: 'heute', day: '2027-01-07', clock: '18:00' },
      { title: 'morgen', day: '2027-01-08', clock: '10:00' },
    ]);
    expect(readCalendar).toHaveBeenCalledWith(
      'google-calendar',
      't',
      NOW.toISOString(),
      '2027-01-08T23:00:00.000Z',
      { eventsOnly: false }
    );
  });

  const withCalendar = () => collect({ readCalendar: true }, { ...PROFILE, mayUseCalendar: true });

  const appointment = (
    title: string,
    start: string,
    end: string,
    { by = ME, project }: { by?: string; project?: string } = {}
  ) =>
    createEvent(by, {
      title,
      location: null,
      description: null,
      place: project ? { kind: 'project', groupId: project } : { kind: 'own', calendarId: null },
      when: { allDay: false, startsAt: start, endsAt: end },
    });

  const google = (title: string, start: string, end: string) =>
    readCalendar.mockResolvedValue({
      events: [{ id: title, title, start, end, allDay: false }],
      free: [],
    });

  it('names own and project appointments', async () => {
    await appointment('Zahnarzt', '2027-01-07T15:00', '2027-01-07T16:00');
    // Vorbei: es ist 7:30 in Berlin.
    await appointment('Frühsport', '2027-01-07T06:00', '2027-01-07T07:00');
    await pool.query(
      `INSERT INTO group_memberships (group_id, user_id, role, is_active)
       VALUES ($1, $2, 'member', true) ON CONFLICT (group_id, user_id) DO NOTHING`,
      [PROJECT, ALEX]
    );
    await appointment('Klausur', '2027-01-08T10:00', '2027-01-08T12:00', {
      by: ALEX,
      project: PROJECT,
    });
    const poll = randomUUID();
    await pool.query(
      `INSERT INTO schedule_polls (id, user_id, share_token, title)
       VALUES ($1, $2, 'tok-vorstand', 'Vorstand')`,
      [poll, ME]
    );
    await pool.query(
      `INSERT INTO schedule_poll_options (poll_id, day, start_time, chosen_at)
       VALUES ($1, '2027-01-07', '19:00', now())`,
      [poll]
    );
    loadSubscriptions.mockResolvedValue({
      entries: [
        {
          title: 'Kreistag',
          allDay: false,
          start: '2027-01-07T12:00:00Z',
          end: '2027-01-07T13:00:00Z',
        },
        {
          title: 'Schon vorbei',
          allDay: false,
          start: '2027-01-07T05:00:00Z',
          end: '2027-01-07T06:00:00Z',
        },
      ],
      subscriptions: [{ id: 's', name: 'Rat', kind: 'link', status: 'ok' }],
    });
    const inputs = await withCalendar();
    expect(inputs.events).toEqual([
      { title: 'Kreistag', day: '2027-01-07', clock: '13:00' },
      { title: 'Zahnarzt', day: '2027-01-07', clock: '15:00' },
      { title: 'Vorstand', day: '2027-01-07', clock: '19:00' },
      { title: 'Klausur', day: '2027-01-08', clock: '10:00' },
    ]);
    expect(inputs.unreadable).toEqual([]);
  });

  it('keeps own appointments when Google fails and says so', async () => {
    await appointment('Zahnarzt', '2027-01-07T15:00', '2027-01-07T16:00');
    readCalendar.mockRejectedValue(new Error('boom'));
    const inputs = await withCalendar();
    expect(inputs.events?.map((e) => e.title)).toEqual(['Zahnarzt']);
    expect(inputs.unreadable).toEqual(['kalender']);
  });

  it('says a subscribed calendar is unreadable, and an empty day stays a read one', async () => {
    listConnections.mockResolvedValue([]);
    loadSubscriptions.mockResolvedValue({
      entries: [],
      subscriptions: [{ id: 's', name: 'Rat', kind: 'link', status: 'unavailable' }],
    });
    expect(await withCalendar()).toMatchObject({ events: [], unreadable: ['kalender'] });
  });

  it('an appointment known twice is told once', async () => {
    await appointment('Zahnarzt', '2027-01-07T15:00', '2027-01-07T16:00');
    google('Zahnarzt', '2027-01-07T15:00:00+01:00', '2027-01-07T16:00:00+01:00');
    const inputs = await withCalendar();
    expect(inputs.events).toEqual([{ title: 'Zahnarzt', day: '2027-01-07', clock: '15:00' }]);
  });

  it('reads nothing of the calendar without access to it', async () => {
    await appointment('Zahnarzt', '2027-01-07T15:00', '2027-01-07T16:00');
    listConnections.mockResolvedValue([]);
    const inputs = await collect({ readCalendar: true });
    expect(inputs).toMatchObject({ events: null, unreadable: [] });
    expect(loadSubscriptions).not.toHaveBeenCalled();
  });

  it('lässt Friend-Chats aus der letzten eigenen Arbeit', async () => {
    for (const [title, friend] of [
      ['Kita-Antrag', null],
      ['Groala', 'assistenz'],
    ]) {
      const thread = randomUUID();
      await pool.query(
        `INSERT INTO chat_threads (id, user_id, title, friend_id) VALUES ($1, $2, $3, $4)`,
        [thread, ME, title, friend]
      );
      await pool.query(
        `INSERT INTO chat_messages (thread_id, role, content, user_id) VALUES ($1, 'user', 'x', $2)`,
        [thread, ME]
      );
    }
    expect((await collect()).recent.map((r) => r.title)).toEqual(['Kita-Antrag']);
  });
});
