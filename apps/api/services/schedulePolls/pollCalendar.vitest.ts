import { type SchedulePollOption } from '@gruenerator/contracts';
import { SCHEDULE_POLL_COPY } from '@gruenerator/contracts';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const sources = vi.hoisted(() => ({
  listEventEntries: vi.fn(),
  listDecidedPolls: vi.fn(),
  loadSubscriptions: vi.fn(),
  readConnectedCalendars: vi.fn(),
}));
vi.mock('../calendar/events/eventRepository.js', () => ({
  listEventEntries: sources.listEventEntries,
}));
vi.mock('./pollRepository.js', () => ({ listDecidedPolls: sources.listDecidedPolls }));
vi.mock('./pollService.js', () => ({ pollPath: (token: string) => `/termine/${token}` }));
vi.mock('../calendar/ics/subscriptions.js', () => ({
  loadSubscriptions: sources.loadSubscriptions,
}));
vi.mock('../connections/connectedCalendars.js', () => ({
  readConnectedCalendars: sources.readConnectedCalendars,
}));

const { matchPollCalendar } = await import('./pollCalendar.js');

const TOKEN = 'b'.repeat(32);
const OPTION: SchedulePollOption = {
  id: 'o1',
  day: '2027-01-10',
  startTime: '18:00',
  endTime: '20:00',
  yes: 0,
  maybe: 0,
  no: 0,
  isChosen: false,
};
const match = () => matchPollCalendar('u1', { token: TOKEN, options: [OPTION] }, { withOwn: true });

beforeEach(() => {
  vi.resetAllMocks();
  sources.listEventEntries.mockResolvedValue({ entries: [], complete: true });
  sources.listDecidedPolls.mockResolvedValue([]);
  sources.loadSubscriptions.mockResolvedValue({ entries: [], subscriptions: [] });
  sources.readConnectedCalendars.mockResolvedValue([]);
});

describe('matchPollCalendar', () => {
  it('an own appointment makes the slot busy', async () => {
    sources.listEventEntries.mockResolvedValue({
      entries: [
        {
          id: 'event:e1',
          title: 'Vorstand',
          allDay: false,
          start: '2027-01-10T16:00:00.000Z',
          end: '2027-01-10T18:00:00.000Z',
        },
      ],
      complete: true,
    });
    expect(await match()).toEqual({
      options: [{ optionId: 'o1', fit: 'belegt', events: ['17:00–19:00 „Vorstand“'] }],
      read: ['eigene Termine'],
      unreadable: [],
      hasConnected: false,
    });
  });

  it('a decided poll makes the slot busy', async () => {
    sources.listDecidedPolls.mockResolvedValue([
      {
        shareToken: 'a'.repeat(32),
        title: 'Klausur',
        slot: { day: '2027-01-10', startTime: '19:00', endTime: '21:00' },
      },
    ]);
    const result = await match();
    expect(result.options).toEqual([
      { optionId: 'o1', fit: 'belegt', events: ['19:00–21:00 „Klausur“'] },
    ]);
    expect(result.read).toEqual([
      'eigene Termine',
      `festgelegte Umfragen (${SCHEDULE_POLL_COPY.plural})`,
    ]);
    expect(sources.listDecidedPolls).toHaveBeenCalledWith('u1', '2027-01-09', '2027-01-12');
  });

  it('a decided poll does not stand in its own way', async () => {
    sources.listDecidedPolls.mockResolvedValue([
      {
        shareToken: TOKEN,
        title: 'Vorstand',
        slot: { day: '2027-01-10', startTime: '18:00', endTime: '20:00' },
      },
    ]);
    const result = await match();
    expect(result.options).toEqual([{ optionId: 'o1', fit: 'frei', events: [] }]);
    expect(result.read).toEqual(['eigene Termine']);
  });

  it('an unreadable calendar is named and never counts as free', async () => {
    sources.listDecidedPolls.mockRejectedValue(new Error('db'));
    sources.readConnectedCalendars.mockResolvedValue([{ provider: 'google-calendar', data: null }]);
    const result = await match();
    expect(result.unreadable).toEqual([
      'Google Kalender',
      `festgelegte Umfragen (${SCHEDULE_POLL_COPY.plural})`,
    ]);
    expect(result.read).toEqual(['eigene Termine']);
    expect(result.hasConnected).toBe(true);
  });

  it('an outage of the connections does not look like none', async () => {
    sources.readConnectedCalendars.mockRejectedValue(new Error('nango'));
    const result = await match();
    expect(sources.readConnectedCalendars.mock.calls[0]?.[3]).toEqual({ strict: true });
    expect(result).toMatchObject({
      read: ['eigene Termine'],
      unreadable: ['verbundene Kalender'],
      hasConnected: true,
    });
  });

  it('nothing readable gives no options', async () => {
    sources.listEventEntries.mockRejectedValue(new Error('db'));
    sources.loadSubscriptions.mockRejectedValue(new Error('redis'));
    expect(await match()).toMatchObject({
      options: [],
      read: [],
      unreadable: ['eigene Termine', 'abonnierte Kalender'],
    });
  });

  it('reads nothing of one’s own without access to the calendar', async () => {
    expect(
      await matchPollCalendar('u1', { token: TOKEN, options: [OPTION] }, { withOwn: false })
    ).toEqual({
      options: [],
      read: [],
      unreadable: [],
      hasConnected: false,
    });
    expect(sources.listEventEntries).not.toHaveBeenCalled();
    expect(sources.listDecidedPolls).not.toHaveBeenCalled();
  });
});
