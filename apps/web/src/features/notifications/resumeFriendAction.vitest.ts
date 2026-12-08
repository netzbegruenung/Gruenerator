import { describe, expect, it, vi } from 'vitest';

const settings = vi.fn(() => Promise.resolve({ status: 200, body: {} }));
vi.mock('@gruenerator/shared/api', () => ({
  getContractsClient: () => ({ friends: { settings } }),
}));

const { resumeFriendAction } = await import('./notificationConfig');

const ctx = (metadata: Record<string, unknown>) => ({
  notification: { id: 'n-1', action_url: '/chat/x', metadata },
  navigate: vi.fn(),
  markAsRead: vi.fn(),
  refreshProfile: vi.fn(),
});

describe('resumeFriendAction', () => {
  it('switches the friend back on and marks the notification read', async () => {
    const c = ctx({ friendId: 'social', paused: true });
    const action = resumeFriendAction(c);
    expect(action?.label).toBe('Wieder einschalten');
    await action?.run(c);
    expect(c.markAsRead).toHaveBeenCalledWith('n-1');
    expect(settings).toHaveBeenCalledWith({
      params: { friendId: 'social' },
      body: { proactive: true },
    });
  });

  it('offers nothing for an unknown friend id', () => {
    expect(resumeFriendAction(ctx({ friendId: 'nope' }))).toBeNull();
  });
});
