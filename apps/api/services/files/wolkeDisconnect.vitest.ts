import { randomUUID } from 'node:crypto';

import { beforeEach, expect, it, vi } from 'vitest';

process.env.CREDENTIAL_ENCRYPTION_KEY = 'ab'.repeat(32);

const redis = vi.hoisted(() => ({
  store: new Map<string, string>(),
  set: vi.fn(),
  get: vi.fn(),
  del: vi.fn(),
}));
const manager = vi.hoisted(() => ({ removeShareLink: vi.fn(), reinsertShareLink: vi.fn() }));
const shares = vi.hoisted(() => ({ takeGroupShares: vi.fn(), restoreGroupShares: vi.fn() }));

vi.mock('../../utils/redis/index.js', () => ({ redisClient: redis }));
vi.mock('../../utils/integrations/nextcloud/index.js', () => ({ NextcloudShareManager: manager }));
vi.mock('../groups/groupShareWriter.js', async () => {
  const { z } = await import('zod');
  return { ...shares, groupShareSnapshotSchema: z.looseObject({}) };
});

const { disconnectShareLink, restoreShareLink } = await import('./wolkeDisconnect.js');

const SECRET = randomUUID();
const LINK = {
  id: 'a',
  share_link: 'https://w.example/s/Tok123',
  label: 'Presse',
  base_url: 'https://w.example',
  share_token: 'Tok123',
  password: SECRET,
  is_active: true,
  mcp_enabled: true,
  write_enabled: true,
  created_at: '2026-12-01T00:00:00.000Z',
};
const SNAPSHOT = { shares: [{ id: 's1', group_id: 'g1' }], comments: [], reactions: [] };

beforeEach(() => {
  vi.clearAllMocks();
  redis.store.clear();
  redis.set.mockImplementation(async (key: string, value: string) => {
    redis.store.set(key, value);
  });
  redis.get.mockImplementation(async (key: string) => redis.store.get(key) ?? null);
  redis.del.mockImplementation(async (key: string) => redis.store.delete(key));
  manager.removeShareLink.mockResolvedValue(LINK);
  manager.reinsertShareLink.mockImplementation(async (_user: string, link: unknown) => link);
  shares.takeGroupShares.mockResolvedValue(SNAPSHOT);
});

it('removes at once and brings back link, rights, password and projects', async () => {
  expect(await disconnectShareLink('u1', 'a')).toEqual({ undoable: true });
  expect(manager.removeShareLink).toHaveBeenCalledWith('u1', 'a');
  expect(shares.takeGroupShares).toHaveBeenCalledWith(
    expect.objectContaining({ contentId: 'a', sharedByUserId: 'u1' })
  );

  expect(await restoreShareLink('u1', 'a')).toEqual(LINK);
  expect(manager.reinsertShareLink).toHaveBeenCalledWith('u1', LINK);
  expect(shares.restoreGroupShares).toHaveBeenCalledWith('u1', SNAPSHOT);
  // Ein zweites Rückgängig findet nichts mehr.
  expect(await restoreShareLink('u1', 'a')).toBeNull();
});

it('keeps the undo entry encrypted, short-lived and per person', async () => {
  await disconnectShareLink('u1', 'a');
  const [, value, options] = redis.set.mock.calls[0];
  expect(value).not.toContain(SECRET);
  expect(value).not.toContain('Tok123');
  expect(options).toEqual({ EX: 600 });
  expect(await restoreShareLink('u2', 'a')).toBeNull();
});

it('disconnects even when the undo cannot be kept, and says so', async () => {
  redis.set.mockRejectedValue(new Error('redis down'));
  expect(await disconnectShareLink('u1', 'a')).toEqual({ undoable: false });
  expect(manager.removeShareLink).toHaveBeenCalledOnce();
});
