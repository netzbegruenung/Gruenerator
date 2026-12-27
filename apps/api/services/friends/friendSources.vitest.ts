/** Wann der Kalenderschalter eines Friends etwas zu lesen hat. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const listConnections = vi.fn();
vi.mock('../connections/ConnectionService.js', () => ({ ConnectionService: { listConnections } }));
vi.mock('../files/index.js', () => ({ getCloudProvider: vi.fn(), listAllCloudRoots: vi.fn() }));
vi.mock('../mcp/McpServerRegistry.js', () => ({ McpServerRegistry: { list: vi.fn() } }));
const loadFriendProfile = vi.fn();
vi.mock('./friendProfile.js', () => ({ loadFriendProfile }));

const { hasReadableCalendar } = await import('./friendSources.js');

beforeEach(() => {
  listConnections.mockResolvedValue([]);
  loadFriendProfile.mockResolvedValue({ mayUseCalendar: true });
});

describe('hasReadableCalendar', () => {
  it('counts the Grünerator calendar for Groala only', async () => {
    expect(await hasReadableCalendar('u1', 'assistenz')).toBe(true);
    expect(await hasReadableCalendar('u1', 'social')).toBe(false);
  });

  it('needs a connection without access to the calendar', async () => {
    loadFriendProfile.mockResolvedValue({ mayUseCalendar: false });
    expect(await hasReadableCalendar('u1', 'assistenz')).toBe(false);
    listConnections.mockResolvedValue([{ provider: 'google-calendar', connected: true }]);
    expect(await hasReadableCalendar('u1', 'assistenz')).toBe(true);
  });
});
