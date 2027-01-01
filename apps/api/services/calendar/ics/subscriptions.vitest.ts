import { beforeEach, describe, expect, it, vi } from 'vitest';

const listSubscriptions = vi.hoisted(() => vi.fn());
const insertSubscription = vi.hoisted(() => vi.fn());
const fetchIcs = vi.hoisted(() => vi.fn());
const redis = vi.hoisted(() => new Map<string, string>());
const ttl = vi.hoisted(() => new Map<string, number | undefined>());
const parsing = vi.hoisted(() => ({ before: vi.fn() }));
const log = vi.hoisted(() => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }));

vi.mock('./subscriptionRepository.js', () => ({
  listSubscriptions,
  insertSubscription,
  cacheKey: (id: string) => id,
}));
vi.mock('./parseIcs.js', async (original) => {
  const real = await original<typeof import('./parseIcs.js')>();
  return {
    parseIcs: (...args: Parameters<typeof real.parseIcs>) => {
      parsing.before();
      return real.parseIcs(...args);
    },
  };
});
vi.mock('./fetchIcs.js', async (original) => ({
  ...(await original<object>()),
  fetchIcs,
}));
vi.mock('../../../utils/redis/index.js', () => ({
  redisClient: {
    get: async (key: string) => redis.get(key) ?? null,
    set: async (key: string, value: string, options?: { EX: number }) => {
      ttl.set(key, options?.EX);
      return redis.set(key, value);
    },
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
  ttl.clear();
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
        editable: false,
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

describe('an address that does not answer', () => {
  it('is left alone for two minutes and stays unavailable', async () => {
    listSubscriptions.mockResolvedValue([stored('dead', 'link', URL)]);
    fetchIcs.mockRejectedValue(new IcsFetchError('Die Adresse ist nicht erreichbar'));
    for (let i = 0; i < 2; i++) {
      const view = await loadSubscriptions('u1', from, to);
      expect(view.subscriptions.map((s) => s.status)).toEqual(['unavailable']);
    }
    expect(fetchIcs).toHaveBeenCalledOnce();
    expect([...ttl.values()]).toEqual([120]);
    expect([...redis.entries()].join()).not.toMatch(/geheim|erreichbar/);
  });

  it('is fetched anew when it is added again', async () => {
    listSubscriptions.mockResolvedValue([stored('new', 'link', URL)]);
    fetchIcs.mockRejectedValueOnce(new IcsFetchError('Die Adresse ist nicht erreichbar'));
    await loadSubscriptions('u1', from, to);
    expect(await addSubscription('u1', { kind: 'link', name: 'x', url: URL })).toMatchObject({
      id: 'new',
    });
    expect(fetchIcs).toHaveBeenCalledTimes(2);
    expect((await loadSubscriptions('u1', from, to)).entries).toHaveLength(1);
  });
});

describe('the cost of reading', () => {
  it('parses a calendar once per content and range, never for another subscription', async () => {
    listSubscriptions.mockResolvedValue([stored('p1', 'file', ICS)]);
    const first = await loadSubscriptions('u1', from, to);
    expect(await loadSubscriptions('u1', from, to)).toEqual(first);
    expect(parsing.before).toHaveBeenCalledTimes(1);

    await loadSubscriptions('u1', from, new Date('2027-01-25T00:00:00Z'));
    expect(parsing.before).toHaveBeenCalledTimes(2);
    listSubscriptions.mockResolvedValue([stored('p1', 'file', ICS.replace('Sitzung', 'Neu'))]);
    expect((await loadSubscriptions('u1', from, to)).entries[0]?.title).toBe('Neu');
    listSubscriptions.mockResolvedValue([stored('p2', 'file', ICS)]);
    expect((await loadSubscriptions('u2', from, to)).entries[0]?.calendarId).toBe('p2');
    expect(parsing.before).toHaveBeenCalledTimes(4);
  });

  it('drops a result after 15 minutes, like the text it came from', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    listSubscriptions.mockResolvedValue([stored('t1', 'file', ICS)]);
    await loadSubscriptions('u1', from, to);
    await vi.advanceTimersByTimeAsync(15 * 60 * 1000);
    await loadSubscriptions('u1', from, to);
    expect(parsing.before).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });

  it('keeps results by their size, not only by their number', async () => {
    const large = ICS.replace('SUMMARY:Sitzung', `SUMMARY:${'ü'.repeat(300)}`).replace(
      'END:VEVENT',
      'RRULE:FREQ=MINUTELY\r\nEND:VEVENT'
    );
    const load = async (id: string) => {
      listSubscriptions.mockResolvedValue([stored(id, 'file', large)]);
      return (await loadSubscriptions('u1', from, to)).entries.length;
    };
    for (let i = 0; i < 8; i++) expect(await load(`big${i}`)).toBe(2_000);
    await load('big7');
    expect(parsing.before).toHaveBeenCalledTimes(8);
    await load('big0');
    expect(parsing.before).toHaveBeenCalledTimes(9);
  });

  it('lets other work run between two files', async () => {
    const order: string[] = [];
    parsing.before.mockImplementation(() => {
      order.push('parse');
      setImmediate(() => order.push('other'));
    });
    listSubscriptions.mockResolvedValue([stored('y1', 'file', ICS), stored('y2', 'file', ICS)]);
    await loadSubscriptions('u1', from, to);
    expect(order.slice(0, 3)).toEqual(['parse', 'other', 'parse']);
    parsing.before.mockReset();
  });

  it('starts every link at once, so slow ones delay nobody', async () => {
    const ids = Array.from({ length: 12 }, (_, i) => `s${i}`);
    listSubscriptions.mockResolvedValue(ids.map((id) => stored(id, 'link', `${URL}?${id}`)));
    const release: (() => void)[] = [];
    fetchIcs.mockImplementation(() => new Promise((resolve) => release.push(() => resolve(ICS))));
    const loading = loadSubscriptions('u1', from, to);
    await new Promise((resolve) => setImmediate(resolve));
    expect(fetchIcs).toHaveBeenCalledTimes(12);
    release.forEach((done) => done());
    expect((await loading).entries).toHaveLength(12);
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

  it('refuses a link that answers with nothing', async () => {
    fetchIcs.mockResolvedValue('');
    expect(await addSubscription('u1', { kind: 'link', name: 'x', url: URL })).toMatchObject({
      status: 400,
    });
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
