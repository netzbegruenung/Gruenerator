/**
 * Was der Tageslauf aus eigenen Inhalten vorlegt: nur Eingeschaltetes, nur im
 * Zeitfenster, jeder Anlass einmal, und eine tote Quelle nimmt die übrigen nicht mit.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const listMyOpenCards = vi.fn();
const loadProjectTaskBoard = vi.fn();
const listAllCloudRoots = vi.fn();
const list = vi.fn();
const listConnections = vi.fn();
const getConnection = vi.fn();
const readCalendar = vi.fn();
const query = vi.fn();

vi.mock('../boards/myOpenCards.js', () => ({ listMyOpenCards }));
vi.mock('../groups/projectTaskBoard.js', () => ({ loadProjectTaskBoard }));
vi.mock('../files/index.js', () => ({ listAllCloudRoots, getCloudProvider: () => ({ list }) }));
vi.mock('../connections/ConnectionService.js', () => ({
  ConnectionService: { listConnections, getConnection },
}));
vi.mock('../connections/calendar.js', () => ({ readCalendar }));
vi.mock('../mcp/McpServerRegistry.js', () => ({ McpServerRegistry: {} }));
vi.mock('../../database/services/PostgresService.js', () => ({
  getPostgresInstance: () => ({ query }),
}));

const { loadPersonalOccasions } = await import('./personalOccasions.js');

const NOW = new Date('2026-12-24T09:00:00Z');
const PROJECT = { id: 'g1', name: 'Hennef' };
const card = (cardId: string, dueDate: string | null) => ({
  boardId: 'b1',
  boardTitle: 'Wahlkampf',
  cardId,
  title: `Karte ${cardId}`,
  dueDate,
});
const entry = (name: string, lastModified: string | null, isDirectory = false) => ({
  path: name,
  name,
  isDirectory,
  lastModified: lastModified ? new Date(lastModified) : null,
  etag: null,
});
const root = (connectionId: string, over = {}) => ({
  connectionId,
  providerId: 'nextcloud-share',
  label: 'Kampagne',
  host: 'wolke.example',
  isActive: true,
  secret: 'https://wolke.example/s/GEHEIM',
  ...over,
});
const ALL = {
  readBoards: true,
  cloudFolders: [{ connectionId: 'w1', path: 'Presse' }],
  readCalendar: true,
};
const OFF = { readBoards: false, cloudFolders: [], readCalendar: false };
const load = (prefs = ALL, seen: string[] = [], project: typeof PROJECT | null = PROJECT) =>
  loadPersonalOccasions({ userId: 'u1', now: NOW, project, prefs }, new Set(seen));

beforeEach(() => {
  vi.resetAllMocks();
  listMyOpenCards.mockResolvedValue([]);
  loadProjectTaskBoard.mockResolvedValue(null);
  listAllCloudRoots.mockResolvedValue([root('w1')]);
  list.mockResolvedValue({ entries: [] });
  listConnections.mockResolvedValue([]);
  query.mockResolvedValue([]);
});

describe('loadPersonalOccasions', () => {
  it('reads nothing while every switch is off', async () => {
    expect(await load(OFF)).toEqual([]);
    for (const source of [listMyOpenCards, loadProjectTaskBoard, listAllCloudRoots, query])
      expect(source).not.toHaveBeenCalled();
    expect(listConnections).not.toHaveBeenCalled();
  });

  it('takes cards due from today to three days ahead, project tasks once', async () => {
    listMyOpenCards.mockResolvedValue([
      card('gestern', '2026-12-23'),
      card('heute', '2026-12-24'),
      card('knapp', '2026-12-27'),
      card('spaeter', '2026-12-28'),
      card('ohne', null),
    ]);
    loadProjectTaskBoard.mockResolvedValue({
      board: { id: 'b1', title: 'Wahlkampf' },
      tasks: [
        { cardId: 'heute', title: 'Karte heute', dueDate: '2026-12-24' },
        { cardId: 'team', title: 'Karte team', dueDate: '2026-12-25' },
      ],
    });
    expect((await load()).map((o) => o.key)).toEqual([
      'card:b1:heute:2026-12-24',
      'card:b1:knapp:2026-12-27',
      'card:b1:team:2026-12-25',
    ]);
  });

  it('presents an occasion once, and again when its date moved', async () => {
    listMyOpenCards.mockResolvedValue([card('a', '2026-12-25')]);
    expect(await load(ALL, ['card:b1:a:2026-12-25'])).toEqual([]);
    expect(await load(ALL, ['card:b1:a:2026-12-24'])).toHaveLength(1);
  });

  it('fills the cap with unseen cards, not with seen ones', async () => {
    const cards = Array.from({ length: 12 }, (_, i) => card(`c${i}`, '2026-12-25'));
    listMyOpenCards.mockResolvedValue(cards);
    const seen = cards.slice(0, 8).map((c) => `card:b1:${c.cardId}:2026-12-25`);
    expect(await load(ALL, seen)).toHaveLength(4);
  });

  it('lists new files by name, never with the share link', async () => {
    list.mockResolvedValue({
      entries: [
        entry('Neu.docx', '2026-12-23T10:00:00Z'),
        entry('Alt.docx', '2026-12-01T10:00:00Z'),
        entry('Ohne.docx', null),
        entry('Ordner', '2026-12-23T10:00:00Z', true),
      ],
    });
    const found = await load();
    expect(found.map((o) => o.label)).toEqual(['Datei „Neu.docx“ in „Kampagne/Presse“']);
    expect(found[0]!.url).toBeNull();
    expect(JSON.stringify(found)).not.toContain('GEHEIM');
  });

  it('leaves the file cap to the provider: it cuts by listing order, not by date', async () => {
    await load();
    expect(list.mock.calls[0]![2]).not.toHaveProperty('maxFiles');
  });

  it('does not open a folder of a connection the person no longer has', async () => {
    listAllCloudRoots.mockResolvedValue([root('andere'), root('w1', { isActive: false })]);
    expect(await load()).toEqual([]);
    expect(list).not.toHaveBeenCalled();
  });

  it('reads only connected calendars and skips untitled events', async () => {
    listConnections.mockResolvedValue([
      { provider: 'microsoft-calendar', connected: true },
      { provider: 'google-calendar', connected: false },
    ]);
    getConnection.mockResolvedValue({ accessToken: 'tok' });
    readCalendar.mockResolvedValue({
      events: [
        { id: 'e1', title: 'Infostand', start: '2026-12-25T23:30:00.000Z', end: '', allDay: false },
        { id: 'e2', title: ' ', start: '2026-12-25T10:00:00.000Z', end: '', allDay: false },
      ],
    });
    // 23:30 UTC is already the 26th in Berlin.
    expect((await load()).map((o) => o.text)).toEqual(['2026-12-26 · Termin „Infostand“']);
    expect(readCalendar).toHaveBeenCalledTimes(1);
  });

  it('keeps the other sources when some fail', async () => {
    listMyOpenCards.mockResolvedValue([card('a', '2026-12-25')]);
    loadProjectTaskBoard.mockRejectedValue(new Error('hocuspocus down'));
    listAllCloudRoots.mockRejectedValue(new Error('wolke down'));
    listConnections.mockRejectedValue(new Error('nango down'));
    query.mockRejectedValue(new Error('db'));
    expect((await load()).map((o) => o.kind)).toEqual(['karte']);
  });

  it('asks for project posts only with a linked project', async () => {
    query.mockResolvedValue([
      { id: 'p1', body: 'Zeile 1\nZeile 2', day: '2026-12-23', share_id: 's1', author: 'Kim' },
    ]);
    expect(await load(ALL, [], null)).toEqual([]);
    expect(await load()).toEqual([
      expect.objectContaining({
        key: 'post:p1',
        url: '/projekte/g1?beitrag=s1',
        text: '2026-12-23 · Beitrag von Kim im Projekt „Hennef“: Zeile 1 Zeile 2',
      }),
    ]);
  });
});
