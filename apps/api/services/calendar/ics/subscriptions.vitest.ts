import { beforeEach, describe, expect, it, vi } from 'vitest';

const listSubscriptions = vi.hoisted(() => vi.fn());
const insertSubscription = vi.hoisted(() => vi.fn());
const fetchIcs = vi.hoisted(() => vi.fn());
const redis = vi.hoisted(() => new Map<string, string>());
const log = vi.hoisted(() => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }));

vi.mock('./subscriptionRepository.js', () => ({
  listSubscriptions,
  insertSubscription,
  cacheKey: (id: string) => id,
}));
vi.mock('./fetchIcs.js', async (original) => ({
  ...(await original<object>()),
  fetchIcs,
}));
vi.mock('../../../utils/redis/index.js', () => ({
  redisClient: {
    get: async (key: string) => redis.get(key) ?? null,
    set: async (key: string, value: string) => redis.set(key, value),
  },
}));
vi.mock('../../../utils/validation/encryption.js', () => ({
  encryptCredential: (text: string) => `enc:${Buffer.from(text).toString('hex')}`,
  decryptCredential: (text: string) => Buffer.from(text.slice(4), 'hex').toString('utf8'),
}));
vi.mock('../../../utils/logger.js', () => ({ createLogger: () => log }));

const { addSubscription, loadSubscriptions } = await import('./subscriptions.js');
const { IcsFetchError } = await import('./fetchIcs.js');
const { encryptCredential } = await import('../../../utils/validation/encryption.js');

const ICS = [
  'BEGIN:VCALENDAR',
  'BEGIN:VEVENT',
  'UID:e1',
  'SUMMARY:Sitzung',
  'DTSTART:20270112T180000Z',
  'END:VEVENT',
  'END:VCALENDAR',
].join('\r\n');
const URL = 'https://cal.example/geheim.ics';
const from = new Date('2027-01-11T00:00:00Z');
const to = new Date('2027-01-18T00:00:00Z');
const stored = (id: string, kind: 'link' | 'file', content: string) => ({
  id,
  name: id,
  kind,
  content_encrypted: encryptCredential(content),
});

beforeEach(() => {
  vi.clearAllMocks();
  redis.clear();
  fetchIcs.mockResolvedValue(ICS);
  insertSubscription.mockResolvedValue('new');
});

describe('loadSubscriptions', () => {
  it('reads links and files, and names what cannot be read without the address', async () => {
    listSubscriptions.mockResolvedValue([
      stored('a', 'link', URL),
      stored('b', 'file', 'kaputt'),
      stored('c', 'link', `${URL}?2`),
    ]);
    fetchIcs.mockImplementation(async (url: string) => {
      if (url.endsWith('?2')) throw new IcsFetchError('Die Adresse ist nicht erreichbar');
      return ICS;
    });
    const view = await loadSubscriptions('u1', from, to);
    expect(view.subscriptions.map((s) => s.status)).toEqual(['ok', 'unavailable', 'unavailable']);
    expect(view.entries).toEqual([
      {
        id: 'subscription:a:e1:2027-01-12T18:00:00.000Z',
        source: 'subscription',
        title: 'Sitzung',
        allDay: false,
        start: '2027-01-12T18:00:00.000Z',
        end: '2027-01-12T18:00:00.000Z',
        path: null,
        calendarId: 'a',
      },
    ]);
    expect(JSON.stringify(log.warn.mock.calls)).not.toContain('geheim');
  });

  it('fetches a link once and keeps it encrypted', async () => {
    listSubscriptions.mockResolvedValue([stored('a', 'link', URL)]);
    await loadSubscriptions('u1', from, to);
    expect((await loadSubscriptions('u1', from, to)).entries).toHaveLength(1);
    expect(fetchIcs).toHaveBeenCalledOnce();
    expect([...redis.values()].join()).toMatch(/^enc:/);
  });
});

describe('addSubscription', () => {
  it('keeps the https form of a link and never returns it', async () => {
    const result = await addSubscription('u1', {
      kind: 'link',
      name: 'Verein',
      url: 'webcal://cal.example/geheim.ics',
    });
    expect(result).toEqual({ id: 'new', name: 'Verein', kind: 'link' });
    expect(insertSubscription).toHaveBeenCalledWith('u1', {
      name: 'Verein',
      kind: 'link',
      content: URL,
    });
  });

  it.each([
    [{ kind: 'link', name: 'x', url: 'http://cal.example' }],
    [{ kind: 'file', name: 'x', content: 'kein Kalender' }],
    [{ kind: 'file', name: 'x', content: 'ä'.repeat(1_100_000) }],
  ] as const)('refuses what it cannot read (%#)', async (input) => {
    expect(await addSubscription('u1', input)).toMatchObject({ status: 400 });
    expect(insertSubscription).not.toHaveBeenCalled();
  });

  it('says when there are too many', async () => {
    insertSubscription.mockResolvedValue(null);
    expect(await addSubscription('u1', { kind: 'file', name: 'x', content: ICS })).toEqual({
      status: 409,
      error: 'Höchstens 20 Kalender',
    });
  });
});
