import { beforeEach, describe, expect, it, vi } from 'vitest';

import { readCalendar } from './calendar.js';

const { get, post } = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));

vi.mock('axios', () => ({ default: { create: () => ({ get, post }) } }));

const start = '2026-12-14T08:00:00.000Z';
const end = '2026-12-14T12:00:00.000Z';
const ninth = '2026-12-14T09:00:00.000Z';
const eleventh = '2026-12-14T11:00:00.000Z';

beforeEach(() => {
  get.mockReset();
  post.mockReset();
});

describe('readCalendar', () => {
  it('uses Google free/busy for availability and merges overlapping blocks', async () => {
    post.mockResolvedValue({
      data: {
        calendars: {
          primary: {
            busy: [
              { start: ninth, end: '2026-12-14T10:30:00Z' },
              { start: '2026-12-14T10:00:00Z', end: eleventh },
            ],
          },
        },
      },
    });
    get
      .mockResolvedValueOnce({ data: { items: [], nextPageToken: 'next' } })
      .mockResolvedValueOnce({
        data: {
          items: [
            {
              id: 'one',
              summary: 'Termin',
              start: { dateTime: ninth },
              end: { dateTime: eleventh },
            },
          ],
        },
      });

    const result = await readCalendar('google-calendar', 'token', start, end);

    expect(result.events).toEqual([
      { id: 'one', title: 'Termin', start: ninth, end: eleventh, allDay: false },
    ]);
    expect(result.free).toEqual([
      { start, end: ninth },
      { start: eleventh, end },
    ]);
    expect(get).toHaveBeenLastCalledWith(expect.any(String), {
      params: expect.objectContaining({ pageToken: 'next' }),
    });
  });

  it('reads only Google events when availability is not asked for', async () => {
    // Google refuses free/busy over long ranges, so a year view must not ask for it.
    post.mockRejectedValue(new Error('timeRangeTooLong'));
    get.mockResolvedValue({
      data: { items: [{ id: 'one', start: { date: '2026-12-14' }, end: { date: '2026-12-15' } }] },
    });
    const result = await readCalendar('google-calendar', 'token', start, end, { eventsOnly: true });
    expect(result.events.map((e) => e.id)).toEqual(['one']);
    expect(post).not.toHaveBeenCalled();
  });

  it('does not report all times as free if Google fails to compute availability', async () => {
    post.mockResolvedValue({
      data: { calendars: { primary: { busy: [], errors: [{ reason: 'internalError' }] } } },
    });
    await expect(readCalendar('google-calendar', 'token', start, end)).rejects.toThrow(
      'free/busy unavailable'
    );
  });

  it('includes Outlook events marked free without blocking those times', async () => {
    const event = {
      subject: 'Termin',
      start: { dateTime: '2026-12-14T09:00:00.0000000', timeZone: 'UTC' },
      end: { dateTime: '2026-12-14T11:00:00.0000000', timeZone: 'UTC' },
      isAllDay: false,
      isCancelled: false,
    };
    get
      .mockResolvedValueOnce({
        data: {
          value: [{ ...event, id: 'free', showAs: 'free' }],
          '@odata.nextLink': 'https://graph.microsoft.com/v1.0/me/calendarView?$skiptoken=next',
        },
      })
      .mockResolvedValueOnce({
        data: { value: [{ ...event, id: 'cancelled', isCancelled: true, showAs: 'busy' }] },
      });

    const result = await readCalendar('microsoft-calendar', 'token', start, end);
    expect(result.events).toEqual([
      { id: 'free', title: 'Termin', start: ninth, end: eleventh, allDay: false, free: true },
    ]);
    expect(result.free).toEqual([{ start, end }]);
  });

  it('marks a Google appointment shown as available as free', async () => {
    const at = { start: { dateTime: ninth }, end: { dateTime: eleventh } };
    get.mockResolvedValue({
      data: {
        items: [
          { id: 'free', transparency: 'transparent', ...at },
          { id: 'busy', transparency: 'opaque', ...at },
        ],
      },
    });
    const result = await readCalendar('google-calendar', 'token', start, end, { eventsOnly: true });
    expect(result.events.map((e) => [e.id, e.free ?? false])).toEqual([
      ['free', true],
      ['busy', false],
    ]);
    expect(get).toHaveBeenLastCalledWith(expect.any(String), {
      params: expect.objectContaining({
        fields: expect.stringContaining('transparency'),
      }),
    });
  });

  it('refuses to follow Outlook pagination to another origin', async () => {
    get.mockResolvedValue({
      data: { value: [], '@odata.nextLink': 'https://example.org/v1.0/me/calendarView' },
    });
    await expect(readCalendar('microsoft-calendar', 'token', start, end)).rejects.toThrow(
      'Unexpected Outlook calendar pagination URL'
    );
    expect(get).toHaveBeenCalledTimes(1);
  });
});
