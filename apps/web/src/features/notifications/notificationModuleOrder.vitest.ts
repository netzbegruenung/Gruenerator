import { describe, expect, it, vi } from 'vitest';

/**
 * `types/index.ts` and `notificationConfig.ts` import each other. Whichever is
 * loaded first must not read the other's exports while it is still being
 * evaluated — the settings tab „Benachrichtigungen" reaches the pair through
 * `types` and crashed with „Cannot access 'NOTIFICATION_TYPES' before
 * initialization" when nothing had loaded the config before.
 */
describe('notification modules load in either order', () => {
  it('types first', async () => {
    vi.resetModules();
    const types = await import('./types');
    const config = await import('./notificationConfig');
    expect(Object.keys(types.NOTIFICATION_TYPES).length).toBeGreaterThan(0);
    expect(config.getNotificationConfig('board_user_mentioned').label).not.toBe('');
  });

  it('config first', async () => {
    vi.resetModules();
    const config = await import('./notificationConfig');
    const types = await import('./types');
    expect(Object.keys(types.NOTIFICATION_TYPES).length).toBeGreaterThan(0);
    expect(config.getNotificationConfig('board_user_mentioned').label).not.toBe('');
  });
});
