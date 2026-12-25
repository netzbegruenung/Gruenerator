import { beforeEach, describe, expect, it, vi } from 'vitest';

const query = vi.hoisted(() => vi.fn());
const visitFriends = vi.hoisted(() => vi.fn());
const markGroupAsRead = vi.hoisted(() => vi.fn());

vi.mock('../../database/services/PostgresService.js', () => ({
  getPostgresInstance: () => ({ query }),
}));
vi.mock('../../services/friends/friendVisit.js', () => ({ visitFriends }));
vi.mock('../../services/notifications/NotificationService.js', () => ({ markGroupAsRead }));

const { briefingContractRouter } = await import('./briefingContractRouter.js');

type TodayArgs = Parameters<typeof briefingContractRouter.today>[0];
type OpenedArgs = Parameters<typeof briefingContractRouter.opened>[0];

const user = { id: 'u1', email: 'u1@example.org' };
const today = () => briefingContractRouter.today({ req: { user } } as unknown as TodayArgs);

beforeEach(() => {
  query.mockReset().mockResolvedValue([]);
  markGroupAsRead.mockReset().mockResolvedValue(undefined);
  // Der Lauf dauert; wer auf ihn wartet, hängt im Test.
  visitFriends.mockReset().mockReturnValue(new Promise(() => {}));
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2027-01-07T08:00:00Z'));
});

describe('POST /api/briefing/today (alte Apps)', () => {
  it('antwortet alten Apps mit disabled und startet den Besuch', async () => {
    expect(await today()).toEqual({
      status: 200,
      body: { status: 'disabled', threadId: null, slugSuffix: null },
    });
    expect(visitFriends).toHaveBeenCalledTimes(1);
    expect(visitFriends).toHaveBeenCalledWith(user);
    expect(query).not.toHaveBeenCalled();
  });

  it('antwortet vor 5 Uhr mit pending, damit die App wieder fragt', async () => {
    // 04:30 in Berlin.
    vi.setSystemTime(new Date('2027-01-07T03:30:00Z'));
    expect((await today()).body).toMatchObject({ status: 'pending', threadId: null });
  });
});

describe('POST /api/briefing/:threadId/opened', () => {
  it('markiert alte Briefing-Chats weiter als geöffnet', async () => {
    query.mockResolvedValue([{ day: '2026-12-20' }]);
    const res = await briefingContractRouter.opened({
      req: { user },
      params: { threadId: 't1' },
    } as unknown as OpenedArgs);
    expect(res).toEqual({ status: 200, body: { success: true } });
    expect(query.mock.calls[0]![0]).toContain('UPDATE daily_briefings');
    expect(markGroupAsRead).toHaveBeenCalledWith('daily-briefing-2026-12-20', 'u1');
  });
});
