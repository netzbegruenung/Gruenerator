import { type SchedulePoll } from '@gruenerator/contracts';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const service = vi.hoisted(() => ({
  answerPoll: vi.fn(async () => {}),
  createPoll: vi.fn(async () => ({ id: 'p1', shareToken: 'a'.repeat(32) })),
  decidePoll: vi.fn(async () => {}),
  listPolls: vi.fn(async (): Promise<unknown[]> => []),
  openPoll: vi.fn(),
  resolvePollToken: vi.fn(async (): Promise<string | null> => null),
  trashPoll: vi.fn(async () => {}),
  updatePoll: vi.fn(async () => {}),
  withdrawAnswer: vi.fn(async () => {}),
}));
vi.mock('../../../services/schedulePolls/pollService.js', () => ({
  ...service,
  asPerson: (userId: string) => ({ userId, guestSecret: null }),
  pollPath: (token: string) => `/termine/${token}`,
}));
const groups = vi.hoisted(() => ({ findGroups: vi.fn(), shareContentToGroup: vi.fn() }));
vi.mock('../../../services/groups/groupQueries.js', () => ({ findGroups: groups.findGroups }));
vi.mock('../../../services/groups/groupContent.js', () => ({
  shareContentToGroup: groups.shareContentToGroup,
}));
vi.mock('../../../services/user/ProfileService.js', () => ({
  getProfileService: () => ({ getProfileById: async () => ({ display_name: 'Mira' }) }),
}));
const readConnectedCalendars = vi.hoisted(() => vi.fn());
vi.mock('../../../services/connections/connectedCalendars.js', () => ({ readConnectedCalendars }));

const own = vi.hoisted(() => ({
  listEventEntries: vi.fn(),
  loadSubscriptions: vi.fn(),
  meetingToolsEntitled: vi.fn(),
}));
vi.mock('../../../services/calendar/events/eventRepository.js', () => ({
  listEventEntries: own.listEventEntries,
}));
vi.mock('../../../services/calendar/ics/subscriptions.js', () => ({
  loadSubscriptions: own.loadSubscriptions,
}));
vi.mock('../../../services/schedulePolls/pollRepository.js', () => ({
  listDecidedPolls: async () => [],
}));
vi.mock('./meetingTools.js', () => ({ meetingToolsEntitled: own.meetingToolsEntitled }));

const logged = vi.hoisted(() => [] as unknown[][]);
vi.mock('../../../utils/logger.js', () => {
  const record = (...args: unknown[]) => void logged.push(args);
  return { createLogger: () => ({ info: record, warn: record, error: record, debug: record }) };
});

const othersMayReadThread = vi.hoisted(() => vi.fn(async () => false));
vi.mock('../services/threadAudience.js', () => ({ othersMayReadThread }));

const { PollError } = await import('../../../services/schedulePolls/pollError.js');
const { makePollCalendarTool, makeSchedulePollTools, pickOption } =
  await import('./schedulePollTools.js');
const { createSourceRegistry } = await import('../services/agenticLoop/sourceRegistry.js');

const TOKEN = 'a'.repeat(32);
const option = (id: string, day: string, startTime: string | null) => ({
  id,
  day,
  startTime,
  endTime: null,
  yes: 0,
  maybe: 0,
  no: 0,
  isChosen: false,
});
const POLL: SchedulePoll = {
  title: 'Vorstand',
  description: null,
  location: null,
  status: 'open',
  closesOn: null,
  deletedAfter: '2027-04-12',
  ownerName: 'Mira',
  options: [
    { ...option('o1', '2027-01-10', '18:00'), yes: 1 },
    option('o2', '2027-01-10', '20:00'),
    option('o3', '2027-01-12', null),
  ],
  answerCount: 1,
  answers: [{ id: 'x', name: 'Freda', isGuest: false, isMine: false, votes: { o1: 'yes' } }],
  myAnswer: null,
  viewer: 'owner',
  manage: { id: 'p1', linkAccess: 'account' },
};

type Result = Record<string, unknown> & { error?: string };
const call = (name: keyof ReturnType<typeof makeSchedulePollTools>, args: unknown, state = {}) => {
  const tools = makeSchedulePollTools({
    state: { agentConfig: { userId: 'u1' }, userLocale: 'de-DE', messages: [], ...state },
    sourceRegistry: createSourceRegistry(),
  } as never);
  return tools[name].execute!(args as never, {} as never) as Promise<Result>;
};
const inList = (title: string, shareToken = TOKEN) => ({ title, shareToken });

beforeEach(() => {
  vi.clearAllMocks();
  own.meetingToolsEntitled.mockResolvedValue(true);
  own.listEventEntries.mockResolvedValue({ entries: [], complete: true });
  own.loadSubscriptions.mockResolvedValue({ entries: [], subscriptions: [] });
  service.openPoll.mockResolvedValue(POLL);
  service.listPolls.mockResolvedValue([inList('Vorstand')]);
});

describe('pickOption', () => {
  const pick = (ref: { tag: string; von?: string }) => pickOption(POLL.options, ref, 'de-DE').id;

  it('finds a date by its day, and by the time where the day has several', () => {
    expect(pick({ tag: '2027-01-12' })).toBe('o3');
    expect(pick({ tag: '2027-01-10', von: '20:00' })).toBe('o2');
  });

  it('reaches a whole day next to a time, and two dates with the same start', () => {
    const options = [
      option('day', '2027-01-10', null),
      { ...option('short', '2027-01-10', '18:00'), endTime: '19:00' },
      { ...option('long', '2027-01-10', '18:00'), endTime: '20:00' },
    ];
    const id = (ref: { von?: string; bis?: string }) =>
      pickOption(options, { tag: '2027-01-10', ...ref }, 'de-DE').id;
    expect(id({})).toBe('day');
    expect(id({ von: '18:00', bis: '20:00' })).toBe('long');
    expect(() => id({ von: '18:00' })).toThrow(/mehrere Termine/);
  });

  it('asks for the time instead of guessing', () => {
    expect(() => pick({ tag: '2027-01-10' })).toThrow(/mehrere Termine/);
    expect(() => pick({ tag: '2027-01-11' })).toThrow(/gibt es in der Umfrage nicht/);
  });
});

describe('finding the poll', () => {
  it('prefers the exact title and lists the links when several fit', async () => {
    service.listPolls.mockResolvedValue([
      inList('Vorstand Januar', 'b'.repeat(32)),
      inList('Vorstand'),
    ]);
    await call('terminumfragen_lesen', { umfrage: 'vorstand' });
    expect(service.openPoll).toHaveBeenLastCalledWith(TOKEN, expect.anything());

    const { error } = await call('terminumfragen_lesen', { umfrage: 'vor' });
    expect(error).toContain('Mehrere Umfragen');
    expect(error).toContain(`/termine/${'b'.repeat(32)}`);
  });

  it('says who manages somebody else’s poll', async () => {
    service.openPoll.mockResolvedValue({ ...POLL, viewer: 'account', manage: null });
    const { error } = await call('terminumfrage_loeschen', { umfrage: 'Vorstand' });
    expect(error).toContain('Nur Mira');
    expect(service.trashPoll).not.toHaveBeenCalled();
  });
});

describe('reading', () => {
  it('says who can when', async () => {
    const result = await call('terminumfragen_lesen', { umfrage: 'Vorstand' });
    expect(result.wer_kann_wann).toEqual([
      { name: 'Freda', antworten: [expect.stringMatching(/18:00.*: ja$/)] },
    ]);
    expect(result.termine).toEqual([
      expect.objectContaining({ ja: 1, passt_am_besten: true }),
      expect.objectContaining({ ja: 0 }),
      expect.objectContaining({ tag: '2027-01-12' }),
    ]);
  });
});

describe('creating', () => {
  it('needs an account by default and gives the link back', async () => {
    const result = await call('terminumfrage_anlegen', {
      titel: 'Vorstand',
      termine: [{ tag: '2027-01-10', von: '18:00' }],
    });
    expect(service.createPoll).toHaveBeenCalledWith('u1', {
      title: 'Vorstand',
      options: [{ day: '2027-01-10', startTime: '18:00', endTime: null }],
      location: null,
      description: null,
      closesOn: null,
      linkAccess: 'account',
    });
    expect(result).toMatchObject({ ok: true, link: expect.stringContaining(`/termine/${TOKEN}`) });
  });

  it('passes a no of the service on as an error for the model', async () => {
    service.createPoll.mockRejectedValueOnce(new PollError('PAST_DATE'));
    const termine = [{ tag: '2020-01-10' }];
    expect((await call('terminumfrage_anlegen', { titel: 'V', termine })).error).toContain(
      'Vergangenheit'
    );
  });

  it('refuses an end before the start', async () => {
    const termine = [{ tag: '2027-01-10', von: '18:00', bis: '17:00' }];
    expect((await call('terminumfrage_anlegen', { titel: 'V', termine })).error).toContain('Ende');
    expect(service.createPoll).not.toHaveBeenCalled();
  });
});

describe('changing', () => {
  it('never discards votes when editing, only when deleting', async () => {
    const termin = { tag: '2027-01-10', von: '18:00' };
    service.updatePoll.mockRejectedValueOnce(new PollError('OPTION_HAS_VOTES'));
    const refused = await call('terminumfrage_bearbeiten', {
      umfrage: 'Vorstand',
      termine_entfernen: [termin],
    });
    expect(refused.error).toContain('schon geantwortet');
    expect(service.updatePoll).toHaveBeenLastCalledWith('u1', 'p1', { removeOptionIds: ['o1'] });

    await call('terminumfrage_loeschen', { umfrage: 'Vorstand', termine: [termin] });
    expect(service.updatePoll).toHaveBeenLastCalledWith('u1', 'p1', {
      removeOptionIds: ['o1'],
      discardVotes: true,
    });
    expect(service.trashPoll).not.toHaveBeenCalled();
  });

  it('clears the deadline with an empty text and refuses an empty change', async () => {
    await call('terminumfrage_bearbeiten', { umfrage: 'Vorstand', antworten_bis: '' });
    expect(service.updatePoll).toHaveBeenCalledWith('u1', 'p1', { closesOn: null });
    expect((await call('terminumfrage_bearbeiten', { umfrage: 'Vorstand' })).error).toContain(
      'keine Änderung'
    );
  });
});

it('keeps earlier answers to dates that are not named', async () => {
  service.openPoll.mockResolvedValue({
    ...POLL,
    myAnswer: { name: 'Mira', votes: { o1: 'yes', o3: 'yes' } },
  });
  await call('terminumfrage_antworten', {
    umfrage: 'Vorstand',
    antworten: [{ tag: '2027-01-12', antwort: 'zur_not' }],
  });
  expect(service.answerPoll).toHaveBeenCalledWith(TOKEN, expect.anything(), {
    votes: { o1: 'yes', o3: 'maybe' },
  });
});

it('says when reopening does not bring the answers back', async () => {
  const reopen = async (status: SchedulePoll['status']) => {
    service.openPoll.mockResolvedValue({ ...POLL, status });
    return (await call('terminumfrage_festlegen', { umfrage: 'Vorstand', wieder_oeffnen: true }))
      .note;
  };
  expect(await reopen('open')).toContain('wieder offen');
  expect(await reopen('closed')).toContain('neuen Frist');
});

it('opens a poll for guests only through the tool that asks first', async () => {
  await call('terminumfrage_teilen', { umfrage: 'Vorstand', ohne_konto: true });
  expect(service.updatePoll).toHaveBeenCalledWith('u1', 'p1', { linkAccess: 'public' });
  expect(groups.shareContentToGroup).not.toHaveBeenCalled();
  expect((await call('terminumfrage_teilen', { umfrage: 'Vorstand' })).error).toBeTruthy();

  service.updatePoll.mockClear();
  await call('terminumfrage_bearbeiten', { umfrage: 'Vorstand', titel: 'Neu', ohne_konto: true });
  expect(service.updatePoll).toHaveBeenCalledWith('u1', 'p1', { title: 'Neu' });
});

it('shares only into a project the person belongs to', async () => {
  groups.findGroups.mockResolvedValue([{ id: 'g1', name: 'Öffentlich', role: null }]);
  const args = { umfrage: 'Vorstand', projekt: 'Fraktion' };
  expect((await call('terminumfrage_teilen', args)).error).toContain('Kein Projekt');
  expect(groups.shareContentToGroup).not.toHaveBeenCalled();

  // Never a guess, and never the project everybody is in.
  const mine = (...names: string[]) =>
    groups.findGroups.mockResolvedValue(names.map((name) => ({ id: name, name, role: 'member' })));
  mine('Grünerator');
  expect((await call('terminumfrage_teilen', { ...args, projekt: 'Grün' })).error).toBeTruthy();
  mine('Kreisfraktion', 'Stadtfraktion');
  expect((await call('terminumfrage_teilen', args)).error).toContain('Mehrere Projekte');
  expect(groups.shareContentToGroup).not.toHaveBeenCalled();
  mine('Kreisfraktion', 'Fraktion');
  groups.shareContentToGroup.mockResolvedValue({ success: true });
  await call('terminumfrage_teilen', args);
  expect(groups.shareContentToGroup.mock.lastCall?.[0]).toMatchObject({ groupId: 'Fraktion' });

  groups.findGroups.mockResolvedValue([{ id: 'g2', name: 'Fraktion', role: 'member' }]);
  groups.shareContentToGroup.mockResolvedValue({ success: true });
  expect(await call('terminumfrage_teilen', args)).toMatchObject({ ok: true });
  expect(groups.shareContentToGroup).toHaveBeenCalledWith(
    expect.objectContaining({
      contentType: 'schedule_polls',
      contentId: 'p1',
      groupId: 'g2',
      permissions: { read: true, write: false },
    })
  );
});

it('does nothing without a session', async () => {
  expect((await call('terminumfragen_lesen', {}, { agentConfig: {} })).error).toBeTruthy();
  expect(service.listPolls).not.toHaveBeenCalled();
});

describe('matching the calendar', () => {
  const match = (
    state: Record<string, unknown> = {
      agentConfig: { userId: 'u1' },
      userLocale: 'de-DE',
      messages: [],
    }
  ) =>
    makePollCalendarTool({
      state,
      sourceRegistry: createSourceRegistry(),
    } as never).execute!({ umfrage: 'Vorstand' }, {} as never) as Promise<Result>;
  // 18:00 in Berlin is 17:00 UTC: busy until 18:45, free from then on.
  const google = {
    provider: 'google-calendar',
    data: {
      events: [
        {
          id: 'e',
          title: 'Fraktion',
          start: '2027-01-10T16:00:00.000Z',
          end: '2027-01-10T18:45:00.000Z',
          allDay: false,
        },
      ],
      free: [
        { start: '2027-01-09T00:00:00.000Z', end: '2027-01-10T16:00:00.000Z' },
        { start: '2027-01-10T18:45:00.000Z', end: '2027-01-14T00:00:00.000Z' },
      ],
    },
  };

  it('marks the turn private before the calendar is read', async () => {
    const state: Record<string, unknown> = { agentConfig: { userId: 'u1' }, userLocale: 'de-DE' };
    readConnectedCalendars.mockImplementation(async () => {
      expect(state.privateContent).toBe(true);
      return [google];
    });
    await match(state);
    expect(state.privateContent).toBe(true);
  });

  it('says per date what fits, proposes an answer and writes nothing', async () => {
    readConnectedCalendars.mockResolvedValue([google]);
    const result = await match();
    expect(result.abgleich).toEqual([
      expect.objectContaining({
        von: '18:00',
        kalender: 'belegt',
        vorschlag: 'nein',
        eintraege: ['17:00–19:45 „Fraktion“'],
      }),
      expect.objectContaining({ von: '20:00', kalender: 'knapp', vorschlag: 'zur_not' }),
      expect.objectContaining({ tag: '2027-01-12', kalender: 'frei', vorschlag: 'ja' }),
    ]);
    expect(service.answerPoll).not.toHaveBeenCalled();
  });

  it('never takes a calendar it could not read for a free one', async () => {
    const dead = { provider: 'microsoft-calendar', data: null };
    readConnectedCalendars.mockResolvedValue([dead]);
    expect((await match()).error).toContain('nicht lesbar: Outlook-Kalender');
    readConnectedCalendars.mockResolvedValue([google, dead]);
    expect(await match()).toMatchObject({
      gelesen: ['Google Kalender'],
      nicht_lesbar: ['Outlook-Kalender'],
    });
  });

  it('reads no calendar in a chat others can read', async () => {
    othersMayReadThread.mockResolvedValueOnce(true);
    const tool = makePollCalendarTool({
      state: { agentConfig: { userId: 'u1' }, userLocale: 'de-DE', messages: [] },
      sourceRegistry: createSourceRegistry(),
      threadId: 't1',
    } as never);
    const result = (await tool.execute!({ umfrage: 'Vorstand' }, {} as never)) as Result;
    expect(result.error).toContain('nur in privaten Chats');
    expect(readConnectedCalendars).not.toHaveBeenCalled();
  });

  it('says where to connect one', async () => {
    readConnectedCalendars.mockResolvedValue([]);
    expect((await match()).error).toContain('/settings/konnektoren');
  });

  describe('with the own appointments', () => {
    const state = { agentConfig: { userId: 'u1' }, calendarEntitled: true, messages: [] };
    // 18:00–19:00 in Berlin on the day of the first two dates.
    const appointment = (over: object = {}) => ({
      id: 'event:e1',
      source: 'event',
      title: 'Sprechstunde',
      allDay: false,
      start: '2027-01-10T17:00:00.000Z',
      end: '2027-01-10T18:00:00.000Z',
      ...over,
    });
    const fits = (result: Result) =>
      (result.abgleich as { kalender: string }[]).map((a) => a.kalender);

    beforeEach(() => {
      readConnectedCalendars.mockResolvedValue([]);
    });

    it('calls a date taken by an own appointment „belegt“ without any connected calendar', async () => {
      own.listEventEntries.mockResolvedValue({ entries: [appointment()], complete: true });

      const result = await match(state);

      expect(own.listEventEntries).toHaveBeenCalledWith('u1', '2027-01-09', '2027-01-14', null);
      expect(fits(result)).toEqual(['belegt', 'frei', 'frei']);
      expect(result.gelesen).toEqual(['eigene Termine']);
      expect(result.note).toContain('Kein Google- oder Outlook-Kalender verbunden');
      expect(Object.keys(result)[0]).toBe('fremder_inhalt');
    });

    it('lists an all-day appointment without letting it block', async () => {
      own.listEventEntries.mockResolvedValue({
        entries: [appointment({ allDay: true, start: '2027-01-12', end: '2027-01-13' })],
        complete: true,
      });

      const result = await match(state);

      expect(fits(result)).toEqual(['frei', 'frei', 'frei']);
      expect((result.abgleich as { eintraege?: string[] }[])[2]!.eintraege).toEqual([
        'ganztägig „Sprechstunde“',
      ]);
    });

    it('reads subscribed calendars and names the broken one', async () => {
      own.loadSubscriptions.mockResolvedValue({
        entries: [appointment({ id: 'subscription:s1:a', source: 'subscription' })],
        subscriptions: [
          { id: 's1', name: 'Fraktion', kind: 'link', status: 'ok' },
          { id: 's2', name: 'Kreisverband', kind: 'link', status: 'unavailable' },
        ],
      });

      const result = await match(state);

      expect(fits(result)[0]).toBe('belegt');
      expect(result.gelesen).toEqual(['eigene Termine', 'abonnierter Kalender „Fraktion“']);
      expect(result.nicht_lesbar).toEqual(['abonnierter Kalender „Kreisverband“']);
    });

    it('says when not all appointments were read', async () => {
      own.listEventEntries.mockResolvedValue({ entries: [], complete: false });
      own.loadSubscriptions.mockRejectedValue(new Error('redis'));

      const result = await match(state);

      expect(result.nicht_lesbar).toEqual(['eigene Termine', 'abonnierte Kalender']);
    });

    it('reads no date as free when a window of the own appointments failed', async () => {
      service.openPoll.mockResolvedValue({
        ...POLL,
        options: [option('o1', '2027-01-10', '18:00'), option('o2', '2027-06-10', '18:00')],
      });
      readConnectedCalendars.mockResolvedValue([google]);
      own.listEventEntries
        .mockResolvedValueOnce({ entries: [], complete: true })
        .mockRejectedValueOnce(new Error('db'));

      const result = await match(state);

      expect(own.listEventEntries).toHaveBeenCalledTimes(2);
      expect(result.gelesen).toEqual(['Google Kalender']);
      expect(result.nicht_lesbar).toEqual(['eigene Termine']);

      readConnectedCalendars.mockResolvedValue([]);
      own.listEventEntries
        .mockResolvedValueOnce({ entries: [], complete: true })
        .mockRejectedValueOnce(new Error('db'));
      expect((await match(state)).error).toContain('nicht lesbar: eigene Termine');
    });

    it('joins the connected calendar with the own appointments', async () => {
      readConnectedCalendars.mockResolvedValue([google]);
      own.listEventEntries.mockResolvedValue({
        entries: [
          appointment({ start: '2027-01-12T09:00:00.000Z', end: '2027-01-12T11:00:00.000Z' }),
        ],
        complete: true,
      });

      const result = await match(state);

      expect(fits(result)).toEqual(['belegt', 'knapp', 'knapp']);
      expect(result.gelesen).toEqual(['Google Kalender', 'eigene Termine']);
    });

    it('refuses when nothing at all can be read', async () => {
      own.listEventEntries.mockRejectedValue(new Error('db'));
      own.loadSubscriptions.mockRejectedValue(new Error('db'));

      expect((await match(state)).error).toContain('nicht lesbar: eigene Termine');
    });

    it('stops waiting for a read that hangs and logs counts only', async () => {
      vi.useFakeTimers();
      try {
        logged.length = 0;
        readConnectedCalendars.mockResolvedValue([google]);
        own.listEventEntries.mockReturnValue(new Promise(() => {}));
        own.loadSubscriptions.mockRejectedValue(new Error('Sprechstunde im Büro'));

        const pending = match(state);
        await vi.advanceTimersByTimeAsync(15_000);
        const result = await pending;

        expect(result.nicht_lesbar).toEqual(['eigene Termine', 'abonnierte Kalender']);
        expect(logged).toContainEqual([
          '[PollCalendar] own calendar read failed',
          { userId: 'u1', windows: 1, eventsFailed: 1, subscriptionsFailed: 1 },
        ]);
        expect(JSON.stringify(logged)).not.toContain('Sprechstunde');
      } finally {
        vi.useRealTimers();
      }
    });

    it('reads no appointments without the entitlement', async () => {
      expect((await match()).error).toContain('/settings/konnektoren');
      own.meetingToolsEntitled.mockResolvedValue(false);
      expect((await match(state)).error).toContain('/settings/konnektoren');

      expect(own.listEventEntries).not.toHaveBeenCalled();
      expect(own.loadSubscriptions).not.toHaveBeenCalled();
    });
  });

  it('stays out of the tools other MCP clients get', () => {
    expect(Object.keys(makeSchedulePollTools({ state: {} } as never))).not.toContain(
      'terminumfrage_kalender_abgleichen'
    );
  });
});
