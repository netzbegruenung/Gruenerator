import {
  calendarPageRangeSchema,
  calendarRangeSchema,
  type MeetingListItem,
} from '@gruenerator/contracts';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { shiftDay } from '../briefing/time.js';

const listMeetingsBetween = vi.hoisted(() => vi.fn());
const listDecidedPolls = vi.hoisted(() => vi.fn());
const listEventEntries = vi.hoisted(() => vi.fn());
const listMyOpenCards = vi.hoisted(() => vi.fn());
const readConnectedCalendars = vi.hoisted(() => vi.fn());
const loadSubscriptions = vi.hoisted(() => vi.fn());
const hasEarlyAccess = vi.hoisted(() => vi.fn());
const env = vi.hoisted(() => ({ NANGO_SECRET_KEY: 'secret' as string | undefined }));
const log = vi.hoisted(() => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }));

vi.mock('../meetings/meetingRepository.js', () => ({
  listMeetingsBetween,
  ASSUMED_DURATION_SECONDS: 3600,
}));
vi.mock('../schedulePolls/pollRepository.js', () => ({ listDecidedPolls }));
vi.mock('./events/eventRepository.js', () => ({ listEventEntries }));
vi.mock('../boards/myOpenCards.js', () => ({ listMyOpenCards }));
vi.mock('../earlyAccess/earlyAccess.js', () => ({ hasEarlyAccess }));
vi.mock('./ics/subscriptions.js', () => ({ loadSubscriptions }));
vi.mock('../connections/connectedCalendars.js', () => ({ readConnectedCalendars }));
vi.mock('../../config/env.js', () => ({ env }));
vi.mock('../../utils/logger.js', () => ({ createLogger: () => log }));

const { loadCalendarView } = await import('./calendarView.js');

/** Monday to Sunday, `to` is exclusive. */
const WEEK = { userId: 'u1', from: '2027-01-11', to: '2027-01-18' };

const meeting = (over: Partial<MeetingListItem>): MeetingListItem => ({
  id: 'm1',
  slugSuffix: 'abc123',
  title: 'Fraktion',
  preview: null,
  startedAt: '2027-01-12T17:00:00.000Z',
  durationSeconds: 1800,
  status: 'ready',
  errorStep: null,
  error: null,
  isOwner: true,
  recordingId: 'r1',
  source: 'browser',
  step: null,
  isReviewed: false,
  hasAudio: false,
  ...over,
});

beforeEach(() => {
  vi.clearAllMocks();
  env.NANGO_SECRET_KEY = 'secret';
  hasEarlyAccess.mockResolvedValue(true);
  listMeetingsBetween.mockResolvedValue([]);
  listDecidedPolls.mockResolvedValue([]);
  listEventEntries.mockResolvedValue({ entries: [], complete: true });
  listMyOpenCards.mockResolvedValue([]);
  readConnectedCalendars.mockResolvedValue([]);
  loadSubscriptions.mockResolvedValue({ entries: [], subscriptions: [] });
});

describe('calendarRangeSchema', () => {
  const from = '2027-01-01';
  const ok = (to: string) => calendarRangeSchema.safeParse({ from, to }).success;

  it('takes 42 days and refuses 43', () => {
    expect(ok(shiftDay(from, 42))).toBe(true);
    expect(ok(shiftDay(from, 43))).toBe(false);
  });

  it('refuses an empty or reversed range', () => {
    expect(ok(from)).toBe(false);
    expect(ok(shiftDay(from, -1))).toBe(false);
  });
});

describe('calendarPageRangeSchema', () => {
  const from = '2027-01-01';
  const ok = (to: string) => calendarPageRangeSchema.safeParse({ from, to }).success;

  it('takes a year with its first and last week filled up, and no more', () => {
    expect(ok(shiftDay(from, 43))).toBe(true);
    expect(ok(shiftDay(from, 378))).toBe(true);
    expect(ok(shiftDay(from, 379))).toBe(false);
    expect(ok(from)).toBe(false);
  });
});

describe('loadCalendarView', () => {
  it('names a source that fails and still returns the others', async () => {
    listMeetingsBetween.mockRejectedValue(new Error('db'));
    listDecidedPolls.mockResolvedValue([
      {
        shareToken: 't',
        title: 'Vorstand',
        slot: { day: '2027-01-12', startTime: '18:00', endTime: null },
      },
    ]);
    const view = await loadCalendarView({ ...WEEK, external: true });
    expect(view.unavailable).toEqual(['recording']);
    expect(view.entries).toMatchObject([
      {
        source: 'poll',
        allDay: false,
        start: '2027-01-12T17:00:00.000Z',
        end: '2027-01-12T18:00:00.000Z',
        path: '/termine/t',
      },
    ]);
  });

  it('logs each failed source once, with the user id', async () => {
    listMeetingsBetween.mockRejectedValue(new Error('db'));
    listMyOpenCards.mockRejectedValue(new Error('boards'));
    readConnectedCalendars.mockRejectedValue(new Error('nango down'));
    await loadCalendarView({ ...WEEK, external: true });
    // The recordings ask for the access first, so theirs is not the first line.
    expect([...log.warn.mock.calls].sort()).toEqual([
      ['calendar source card failed', { userId: 'u1', error: 'boards' }],
      ['calendar source external failed', { userId: 'u1', error: 'nango down' }],
      ['calendar source recording failed', { userId: 'u1', error: 'db' }],
    ]);
  });

  it('counts a source that takes too long as failed', async () => {
    vi.useFakeTimers();
    try {
      listDecidedPolls.mockReturnValue(new Promise(() => {}));
      const pending = loadCalendarView({ ...WEEK, external: false });
      await vi.advanceTimersByTimeAsync(5_000);
      expect((await pending).unavailable).toEqual(['poll']);
      expect(log.warn).toHaveBeenCalledOnce();
    } finally {
      vi.useRealTimers();
    }
  });

  it('asks the sources for the days of Berlin', async () => {
    await loadCalendarView({ ...WEEK, external: true });
    const range = [new Date('2027-01-10T23:00:00.000Z'), new Date('2027-01-17T23:00:00.000Z')];
    expect(listMeetingsBetween).toHaveBeenCalledWith('u1', ...range);
    expect(listDecidedPolls).toHaveBeenCalledWith('u1', WEEK.from, WEEK.to);
    expect(readConnectedCalendars).toHaveBeenCalledWith('u1', ...range, {
      strict: true,
      eventsOnly: true,
    });
    expect(listMyOpenCards).toHaveBeenCalledWith(
      'u1',
      expect.objectContaining({ ownUnassigned: true, maxBoards: 200 })
    );
  });

  it('loads only the wanted sources', async () => {
    listMeetingsBetween.mockRejectedValue(new Error('db'));
    const view = await loadCalendarView({ ...WEEK, external: false, sources: ['event'] });
    expect(view.unavailable).toEqual([]);
    expect(listEventEntries).toHaveBeenCalledOnce();
    expect(listMeetingsBetween).not.toHaveBeenCalled();
    expect(listDecidedPolls).not.toHaveBeenCalled();
    expect(listMyOpenCards).not.toHaveBeenCalled();
  });

  it('leaves recordings out for whoever may not use meetings', async () => {
    hasEarlyAccess.mockResolvedValue(false);
    listMeetingsBetween.mockResolvedValue([meeting({})]);
    const view = await loadCalendarView({ ...WEEK, external: false });
    expect(view).toMatchObject({ entries: [], unavailable: [] });
    expect(hasEarlyAccess).toHaveBeenCalledWith('u1', 'meetings');
    expect(listMeetingsBetween).not.toHaveBeenCalled();
  });

  it('leads each recording to where it can be opened', async () => {
    listMeetingsBetween.mockResolvedValue([
      meeting({ id: 'a' }),
      meeting({ id: 'b', status: 'failed' }),
      meeting({ id: 'c', status: 'transcribing', recordingId: null, durationSeconds: null }),
    ]);
    const view = await loadCalendarView({ ...WEEK, external: false });
    expect(view.entries.map((e) => [e.id, e.path, e.end])).toEqual([
      ['recording:a', '/meetings/fraktion-abc123', '2027-01-12T17:30:00.000Z'],
      ['recording:b', '/meetings/auswertung/r1', '2027-01-12T17:30:00.000Z'],
      ['recording:c', '/meetings/aufnahmen', '2027-01-12T18:00:00.000Z'],
    ]);
  });

  it('shows open cards due in the range as all-day entries, before timed ones', async () => {
    const card = (cardId: string, dueDate: string | null) => ({
      boardId: 'b1',
      boardTitle: 'B',
      cardId,
      title: cardId,
      dueDate,
    });
    listMeetingsBetween.mockResolvedValue([meeting({ startedAt: '2027-01-11T23:00:00.000Z' })]);
    listMyOpenCards.mockResolvedValue([
      card('before', '2027-01-10'),
      card('inside', '2027-01-12'),
      card('after', '2027-01-18'),
      card('undated', null),
    ]);
    const view = await loadCalendarView({ ...WEEK, external: false });
    expect(view.entries.map((e) => e.id)).toEqual(['card:b1:inside', 'recording:m1']);
    expect(view.entries[0]).toMatchObject({
      allDay: true,
      start: '2027-01-12',
      end: '2027-01-13',
      path: '/boards/b1?card=inside',
    });
  });

  it('encodes the card id, which is free text from the board, in its path', async () => {
    listMyOpenCards.mockResolvedValue([
      { boardId: 'b1', boardTitle: 'B', cardId: 'a&b\r\nc', title: 't', dueDate: '2027-01-12' },
    ]);
    const view = await loadCalendarView({ ...WEEK, external: false });
    expect(view.entries.find((e) => e.source === 'card')?.path).toBe(
      '/boards/b1?card=a%26b%0D%0Ac'
    );
  });

  it('names both providers when Nango is down', async () => {
    readConnectedCalendars.mockRejectedValue(new Error('nango down'));
    const view = await loadCalendarView({ ...WEEK, external: true });
    expect(view.unavailable).toEqual(['google-calendar', 'microsoft-calendar']);
    expect(view.connected).toBeNull();
  });

  it('names a connected calendar that cannot be read', async () => {
    readConnectedCalendars.mockResolvedValue([
      { provider: 'google-calendar', data: null },
      {
        provider: 'microsoft-calendar',
        data: {
          free: [],
          events: [
            {
              id: 'e',
              title: 'Call',
              allDay: false,
              start: '2027-01-12T09:00:00.000Z',
              end: '2027-01-12T10:00:00.000Z',
            },
          ],
        },
      },
    ]);
    const view = await loadCalendarView({ ...WEEK, external: true });
    expect(view.unavailable).toEqual(['google-calendar']);
    expect(view.connected).toEqual(['google-calendar', 'microsoft-calendar']);
    expect(view.entries).toMatchObject([{ id: 'microsoft-calendar:e', path: null }]);
  });

  it('has no connected calendar and no failure without a Nango key', async () => {
    env.NANGO_SECRET_KEY = undefined;
    const view = await loadCalendarView({ ...WEEK, external: true });
    expect(readConnectedCalendars).not.toHaveBeenCalled();
    expect(view).toMatchObject({ connected: [], unavailable: [] });
  });

  it('never asks for external calendars when external is false', async () => {
    const view = await loadCalendarView({ ...WEEK, external: false });
    expect(readConnectedCalendars).not.toHaveBeenCalled();
    expect(view).toMatchObject({ connected: null, unavailable: [] });
  });

  it.each(['2027-03-28', '2027-10-31'])('keeps an all-day Outlook event on %s', async (day) => {
    const next = shiftDay(day, 1);
    readConnectedCalendars.mockResolvedValue([
      {
        provider: 'microsoft-calendar',
        data: {
          free: [],
          events: [
            {
              id: 'o',
              title: '',
              allDay: true,
              start: `${day}T00:00:00.000Z`,
              end: `${next}T00:00:00.000Z`,
            },
          ],
        },
      },
    ]);
    const view = await loadCalendarView({
      userId: 'u1',
      from: shiftDay(day, -1),
      to: shiftDay(day, 2),
      external: true,
    });
    expect(view.entries[0]).toMatchObject({
      title: 'Ohne Titel',
      allDay: true,
      start: day,
      end: next,
    });
  });

  it('drops an all-day event that only touches the range through the UTC offset', async () => {
    readConnectedCalendars.mockResolvedValue([
      {
        provider: 'microsoft-calendar',
        data: {
          free: [],
          events: [
            {
              id: 'o',
              title: 'Vortag',
              allDay: true,
              start: '2027-01-10T00:00:00.000Z',
              end: '2027-01-11T00:00:00.000Z',
            },
          ],
        },
      },
    ]);
    expect((await loadCalendarView({ ...WEEK, external: true })).entries).toEqual([]);
  });

  it('marks cards as incomplete when a board does not load', async () => {
    listMyOpenCards.mockImplementation(async (_u, o) => {
      o.onBoardError();
      return [];
    });
    expect((await loadCalendarView({ ...WEEK, external: false })).unavailable).toEqual(['card']);
  });

  it('shows subscribed calendars and names one that cannot be read', async () => {
    const subscription = { id: 's1', name: 'Verein', kind: 'link', status: 'unavailable' };
    loadSubscriptions.mockResolvedValue({ entries: [], subscriptions: [subscription] });
    const view = await loadCalendarView({ ...WEEK, external: true });
    expect(view.unavailable).toEqual(['subscription']);
    expect(view.subscriptions).toEqual([subscription]);
    expect(loadSubscriptions).toHaveBeenCalledWith(
      'u1',
      new Date('2027-01-10T23:00:00.000Z'),
      new Date('2027-01-17T23:00:00.000Z')
    );
  });

  it('never reads subscriptions when external is false', async () => {
    const view = await loadCalendarView({ ...WEEK, external: false });
    expect(loadSubscriptions).not.toHaveBeenCalled();
    expect(view.subscriptions).toEqual([]);
  });
});
