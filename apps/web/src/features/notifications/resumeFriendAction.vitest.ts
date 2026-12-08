import { beforeEach, describe, expect, it, vi } from 'vitest';

const settings = vi.fn();
vi.mock('@gruenerator/shared/api', () => ({
  getContractsClient: () => ({ friends: { settings } }),
}));
const toastError = vi.fn();
vi.mock('sonner', () => ({ toast: { error: toastError } }));

const { resumeFriendAction } = await import('./notificationConfig');

const ctx = (metadata: Record<string, unknown>) => ({
  notification: { id: 'n-1', action_url: '/chat/x', metadata },
  navigate: vi.fn(),
  markAsRead: vi.fn(),
  refreshProfile: vi.fn(),
  refreshFriends: vi.fn(),
});

describe('resumeFriendAction', () => {
  beforeEach(() => {
    settings.mockReset();
    toastError.mockReset();
  });

  it('switches the friend back on, marks the notification read and refreshes the friends', async () => {
    settings.mockResolvedValue({ status: 200, body: { proactive: true, pausedReason: null } });
    const c = ctx({ friendId: 'social', paused: true });
    const action = resumeFriendAction(c);
    expect(action?.label).toBe('Wieder einschalten');
    await action?.run(c);
    expect(settings).toHaveBeenCalledWith({
      params: { friendId: 'social' },
      body: { proactive: true },
    });
    expect(c.markAsRead).toHaveBeenCalledWith('n-1');
    expect(c.refreshFriends).toHaveBeenCalled();
    expect(toastError).not.toHaveBeenCalled();
  });

  it.each([
    ['an error status', () => settings.mockResolvedValue({ status: 404, body: {} })],
    ['a network error', () => settings.mockRejectedValue(new Error('offline'))],
  ])('keeps the notification unread and says so on %s', async (_label, arrange) => {
    arrange();
    const c = ctx({ friendId: 'social', paused: true });
    await resumeFriendAction(c)?.run(c);
    expect(c.markAsRead).not.toHaveBeenCalled();
    expect(c.refreshFriends).not.toHaveBeenCalled();
    expect(toastError).toHaveBeenCalledTimes(1);
  });

  it('offers nothing for an unknown friend id', () => {
    expect(resumeFriendAction(ctx({ friendId: 'nope' }))).toBeNull();
  });
});
