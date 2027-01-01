/**
 * Handler tests for the chat thread sharing contract router.
 *
 * Pins the authorization shape (owner-only management, 404-not-403 on the
 * shared resolve so existence is never confirmed), the group-share upsert
 * (mode switch = same call, permissions JSON carries write:false for
 * Nur lesen), the link-share revoke, and what fork hands over.
 *
 * PostgresService and threadAccessService are mocked; handlers are called
 * directly on the router object (no HTTP), like shareReadContractRouter.vitest.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { Request } from 'express';

const queryMock = vi.fn();
const accessLevelMock = vi.fn();
const canShareMock = vi.fn();
const closeShareRoomMock = vi.fn();
const forkThreadMock = vi.fn();

vi.mock('../../database/services/PostgresService.js', () => ({
  getPostgresInstance: () => ({ query: queryMock }),
}));

vi.mock('../../services/groups/groupMembership.js', () => ({
  assertCanShareToGroup: canShareMock,
  listShareTargetGroups: vi.fn(),
}));

vi.mock('./services/threadAccessService.js', () => ({
  getThreadAccessLevel: accessLevelMock,
  // The departed-owner rule (#5678) is pinned against Postgres in
  // threadOwnerLeftProject.db.vitest.ts.
  isThreadOwner: async () => true,
}));

// The copy statement is pinned against Postgres in threadForkService.db.vitest.ts.
vi.mock('./services/threadForkService.js', () => ({ forkThread: forkThreadMock }));

vi.mock('../../services/collab/collabRooms.js', () => ({
  closeShareRoom: closeShareRoomMock,
}));

const { chatThreadSharingContractRouter } = await import('./chatThreadSharingContractRouter.js');

const THREAD_ID = '550e8400-e29b-41d4-a716-446655440001';
const GROUP_ID = '550e8400-e29b-41d4-a716-446655440009';
const OWNER = 'owner-1';
const VIEWER = 'viewer-1';

const reqAs = (userId: string) => ({ user: { id: userId } }) as unknown as Request;

beforeEach(() => {
  queryMock.mockReset();
  accessLevelMock.mockReset();
  canShareMock.mockReset().mockResolvedValue({});
  forkThreadMock.mockReset();
  closeShareRoomMock.mockReset().mockResolvedValue(undefined);
});

describe('resolveShared', () => {
  const threadRow = {
    id: THREAD_ID,
    slug_suffix: 'abc234',
    title: 'Klimaplan',
    agent_id: 'gruenerator-universal',
    created_at: '2026-09-01T00:00:00Z',
    updated_at: '2026-09-02T00:00:00Z',
    share_mode: 'authenticated',
    owner_name: 'Moritz',
  };

  it('resolves a UUID directly (no slug lookup query)', async () => {
    accessLevelMock.mockResolvedValue('read');
    queryMock.mockResolvedValueOnce([threadRow]);

    const res = await chatThreadSharingContractRouter.resolveShared({
      req: reqAs(VIEWER),
      params: { slugOrId: THREAD_ID },
    } as never);

    expect(res.status).toBe(200);
    const body = res.body as { id: string; accessLevel: string; shareMode: string };
    expect(body.id).toBe(THREAD_ID);
    expect(body.accessLevel).toBe('read');
    expect(body.shareMode).toBe('authenticated');
    // Only the metadata query ran — the UUID needed no slug resolution.
    expect(queryMock).toHaveBeenCalledTimes(1);
  });

  it('resolves a Notion-style slug via its 6-char suffix', async () => {
    accessLevelMock.mockResolvedValue('read');
    queryMock
      .mockResolvedValueOnce([{ id: THREAD_ID }]) // slug_suffix lookup
      .mockResolvedValueOnce([threadRow]);

    const res = await chatThreadSharingContractRouter.resolveShared({
      req: reqAs(VIEWER),
      params: { slugOrId: 'klimaplan-abc234' },
    } as never);

    expect(res.status).toBe(200);
    const slugCall = queryMock.mock.calls[0];
    expect(slugCall?.[1]).toEqual(['abc234']);
  });

  it('tells the owner whether the chat holds calendar or meeting content', async () => {
    accessLevelMock.mockResolvedValue('owner');
    for (const holds of [true, false]) {
      queryMock.mockResolvedValueOnce([{ ...threadRow, holds_private_content: holds }]);

      const res = await chatThreadSharingContractRouter.resolveShared({
        req: reqAs(OWNER),
        params: { slugOrId: THREAD_ID },
      } as never);

      expect(res.body).toMatchObject({ holdsPrivateContent: holds });
    }
    expect(String(queryMock.mock.calls[0]?.[0])).toContain('t.holds_private_content');
  });

  it.each(['read', 'write'])('leaves the field out for %s access', async (level) => {
    accessLevelMock.mockResolvedValue(level);
    queryMock.mockResolvedValueOnce([{ ...threadRow, holds_private_content: true }]);

    const res = await chatThreadSharingContractRouter.resolveShared({
      req: reqAs(VIEWER),
      params: { slugOrId: THREAD_ID },
    } as never);

    expect(res.status).toBe(200);
    expect(res.body).not.toHaveProperty('holdsPrivateContent');
  });

  it("404s (never 403) when access is 'none' — existence stays unconfirmed", async () => {
    accessLevelMock.mockResolvedValue('none');
    queryMock.mockResolvedValueOnce([{ id: THREAD_ID }]);

    const res = await chatThreadSharingContractRouter.resolveShared({
      req: reqAs(VIEWER),
      params: { slugOrId: 'klimaplan-abc234' },
    } as never);

    expect(res.status).toBe(404);
  });

  it('404s on a string that is neither UUID nor valid slug', async () => {
    const res = await chatThreadSharingContractRouter.resolveShared({
      req: reqAs(VIEWER),
      params: { slugOrId: 'not-a-slug!' },
    } as never);

    expect(res.status).toBe(404);
    expect(queryMock).not.toHaveBeenCalled();
  });
});

describe('shareWithGroup', () => {
  it('404s on a non-UUID threadId without touching the DB (no 22P02 → 500)', async () => {
    const res = await chatThreadSharingContractRouter.shareWithGroup({
      req: reqAs(OWNER),
      params: { threadId: '__LOCALID_abc' },
      body: { groupId: GROUP_ID, mode: 'read' },
    } as never);

    expect(res.status).toBe(404);
    expect(queryMock).not.toHaveBeenCalled();
  });

  it('403s for a non-owner', async () => {
    queryMock.mockResolvedValueOnce([{ user_id: OWNER }]); // ownership check

    const res = await chatThreadSharingContractRouter.shareWithGroup({
      req: reqAs(VIEWER),
      params: { threadId: THREAD_ID },
      body: { groupId: GROUP_ID, mode: 'read' },
    } as never);

    expect(res.status).toBe(403);
  });

  it('403s when the owner may not share into the group (non-member or system group)', async () => {
    queryMock.mockResolvedValueOnce([{ user_id: OWNER }]); // ownership
    canShareMock.mockRejectedValueOnce(new Error('Keine Berechtigung für diese Aktion.'));

    const res = await chatThreadSharingContractRouter.shareWithGroup({
      req: reqAs(OWNER),
      params: { threadId: THREAD_ID },
      body: { groupId: GROUP_ID, mode: 'write' },
    } as never);

    expect(res.status).toBe(403);
  });

  it("writes write:false for mode 'read' via INSERT when no share exists", async () => {
    queryMock
      .mockResolvedValueOnce([{ user_id: OWNER }]) // ownership
      .mockResolvedValueOnce([{ inserted: true }]); // upsert: new row

    const res = await chatThreadSharingContractRouter.shareWithGroup({
      req: reqAs(OWNER),
      params: { threadId: THREAD_ID },
      body: { groupId: GROUP_ID, mode: 'read' },
    } as never);

    expect(res.status).toBe(200);
    const insertCall = queryMock.mock.calls[1];
    expect(String(insertCall?.[0])).toContain('INSERT INTO group_content_shares');
    // write is false for Nur lesen.
    expect(insertCall?.[1]).toEqual([
      'chat_threads',
      THREAD_ID,
      GROUP_ID,
      OWNER,
      JSON.stringify({ read: true, write: false, collaborative: false }),
      null,
    ]);
  });

  it('switches an existing share via the upsert (no 409) and closes its room', async () => {
    queryMock
      .mockResolvedValueOnce([{ user_id: OWNER }]) // ownership
      .mockResolvedValueOnce([{ inserted: false }]); // upsert: permissions changed

    const res = await chatThreadSharingContractRouter.shareWithGroup({
      req: reqAs(OWNER),
      params: { threadId: THREAD_ID },
      body: { groupId: GROUP_ID, mode: 'write' },
    } as never);

    expect(res.status).toBe(200);
    expect(queryMock).toHaveBeenCalledTimes(2);
    const upsert = queryMock.mock.calls[1];
    expect(String(upsert?.[0])).toContain('DO UPDATE SET permissions = EXCLUDED.permissions');
    expect(JSON.parse(String(upsert?.[1]?.[4]))).toMatchObject({ write: true });
    // The members' open sessions must pick up the new rights.
    expect(closeShareRoomMock).toHaveBeenCalledWith('chat_threads', THREAD_ID);
  });
});

describe('listGroupShares', () => {
  it("maps write:false to mode 'read' and missing keys to 'write' (legacy)", async () => {
    queryMock
      .mockResolvedValueOnce([{ user_id: OWNER }]) // ownership
      .mockResolvedValueOnce([
        {
          group_id: GROUP_ID,
          group_name: 'KV Musterstadt',
          shared_at: '2026-09-01',
          can_write: false,
        },
        { group_id: 'g2', group_name: 'LAG Klima', shared_at: '2026-09-02', can_write: true },
      ]);

    const res = await chatThreadSharingContractRouter.listGroupShares({
      req: reqAs(OWNER),
      params: { threadId: THREAD_ID },
    } as never);

    expect(res.status).toBe(200);
    const body = res.body as Array<{ mode: string }>;
    expect(body[0]?.mode).toBe('read');
    expect(body[1]?.mode).toBe('write');
  });
});

describe('unshareGroup', () => {
  it("closes the thread's chat room after removing the group share", async () => {
    queryMock
      .mockResolvedValueOnce([{ user_id: OWNER }]) // ownership
      .mockResolvedValueOnce([{ id: 'share-1' }]); // DELETE … RETURNING id

    const res = await chatThreadSharingContractRouter.unshareGroup({
      req: reqAs(OWNER),
      params: { threadId: THREAD_ID, groupId: GROUP_ID },
    } as never);

    expect(res.status).toBe(200);
    expect(String(queryMock.mock.calls[1]?.[0])).toContain('DELETE FROM group_content_shares');
    expect(closeShareRoomMock).toHaveBeenCalledWith('chat_threads', THREAD_ID);
    expect(closeShareRoomMock.mock.invocationCallOrder[0]).toBeGreaterThan(
      queryMock.mock.invocationCallOrder[1] ?? Infinity
    );
  });

  it('closes nothing for a non-owner', async () => {
    queryMock.mockResolvedValueOnce([{ user_id: OWNER }]);

    const res = await chatThreadSharingContractRouter.unshareGroup({
      req: reqAs(VIEWER),
      params: { threadId: THREAD_ID, groupId: GROUP_ID },
    } as never);

    expect(res.status).toBe(403);
    expect(closeShareRoomMock).not.toHaveBeenCalled();
  });
});

describe('updateShareMode', () => {
  it('owner sets authenticated and receives the slug for the link', async () => {
    queryMock
      .mockResolvedValueOnce([{ user_id: OWNER }]) // ownership
      .mockResolvedValueOnce([
        { share_mode: 'authenticated', slug_suffix: 'abc234', title: 'Klimaplan' },
      ]);

    const res = await chatThreadSharingContractRouter.updateShareMode({
      req: reqAs(OWNER),
      params: { threadId: THREAD_ID },
      body: { shareMode: 'authenticated' },
    } as never);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      shareMode: 'authenticated',
      slugSuffix: 'abc234',
      title: 'Klimaplan',
    });
  });

  it('403s for a non-owner', async () => {
    queryMock.mockResolvedValueOnce([{ user_id: OWNER }]);

    const res = await chatThreadSharingContractRouter.updateShareMode({
      req: reqAs(VIEWER),
      params: { threadId: THREAD_ID },
      body: { shareMode: 'private' },
    } as never);

    expect(res.status).toBe(403);
  });
});

describe('fork', () => {
  it('404s without any access', async () => {
    accessLevelMock.mockResolvedValue('none');

    const res = await chatThreadSharingContractRouter.fork({
      req: reqAs(VIEWER),
      params: { threadId: THREAD_ID },
      body: {},
    } as never);

    expect(res.status).toBe(404);
    expect(queryMock).not.toHaveBeenCalled();
  });

  it('copies a readable chat as messages only', async () => {
    accessLevelMock.mockResolvedValue('read');
    queryMock.mockResolvedValueOnce([{ title: 'Klimaplan' }]);
    forkThreadMock.mockResolvedValueOnce({
      id: 'new-thread',
      slug_suffix: 'zz9999',
      title: 'Kopie von Klimaplan',
    });

    const res = await chatThreadSharingContractRouter.fork({
      req: reqAs(VIEWER),
      params: { threadId: THREAD_ID },
      body: {},
    } as never);

    expect(res).toEqual({
      status: 200,
      body: { threadId: 'new-thread', slugSuffix: 'zz9999', title: 'Kopie von Klimaplan' },
    });
    expect(forkThreadMock).toHaveBeenCalledWith({
      sourceThreadId: THREAD_ID,
      userId: VIEWER,
      ownChat: false,
      title: 'Kopie von Klimaplan',
      upToMessageId: null,
    });
  });

  it('copies an own chat up to an answer; a team member with write access is not the owner', async () => {
    queryMock.mockResolvedValue([{ title: 'Klimaplan' }]);
    forkThreadMock.mockResolvedValue({ id: 'n', slug_suffix: null, title: 'k' });
    const call = (level: string) => {
      accessLevelMock.mockResolvedValue(level);
      return chatThreadSharingContractRouter.fork({
        req: reqAs(OWNER),
        params: { threadId: THREAD_ID },
        body: { upToMessageId: GROUP_ID },
      } as never);
    };

    await call('owner');
    expect(forkThreadMock).toHaveBeenLastCalledWith(
      expect.objectContaining({ ownChat: true, upToMessageId: GROUP_ID })
    );
    await call('write');
    expect(forkThreadMock).toHaveBeenLastCalledWith(expect.objectContaining({ ownChat: false }));
  });

  it('answers 404 when the answer is not in the chat', async () => {
    accessLevelMock.mockResolvedValue('owner');
    queryMock.mockResolvedValueOnce([{ title: 'Klimaplan' }]);
    forkThreadMock.mockResolvedValueOnce(null);

    const res = await chatThreadSharingContractRouter.fork({
      req: reqAs(OWNER),
      params: { threadId: THREAD_ID },
      body: { upToMessageId: GROUP_ID },
    } as never);

    expect(res.status).toBe(404);
  });

  it('truncates the fork title to 255 characters', async () => {
    accessLevelMock.mockResolvedValue('owner');
    queryMock.mockResolvedValueOnce([{ title: 'x'.repeat(300) }]);
    forkThreadMock.mockResolvedValueOnce({ id: 'n', slug_suffix: null, title: 'k' });

    await chatThreadSharingContractRouter.fork({
      req: reqAs(OWNER),
      params: { threadId: THREAD_ID },
      body: {},
    } as never);

    const { title } = forkThreadMock.mock.calls[0]![0] as { title: string };
    expect(title.length).toBe(255);
    expect(title.startsWith('Kopie von ')).toBe(true);
  });
});

describe('Temporärer Chat is never shared, linked or copied', () => {
  it('shareWithGroup refuses it and writes no share', async () => {
    queryMock.mockResolvedValueOnce([{ user_id: OWNER, is_temporary: true }]);

    const res = await chatThreadSharingContractRouter.shareWithGroup({
      req: reqAs(OWNER),
      params: { threadId: THREAD_ID },
      body: { groupId: GROUP_ID, mode: 'write' },
    } as never);

    expect(res.status).toBe(403);
    expect(queryMock).toHaveBeenCalledTimes(1);
    expect(canShareMock).not.toHaveBeenCalled();
  });

  it('updateShareMode refuses a link share and writes nothing', async () => {
    queryMock.mockResolvedValueOnce([{ user_id: OWNER, is_temporary: true }]);

    const res = await chatThreadSharingContractRouter.updateShareMode({
      req: reqAs(OWNER),
      params: { threadId: THREAD_ID },
      body: { shareMode: 'authenticated' },
    } as never);

    expect(res.status).toBe(403);
    expect(queryMock).toHaveBeenCalledTimes(1);
  });

  it('updateShareMode still lets it go back to private', async () => {
    queryMock
      .mockResolvedValueOnce([{ user_id: OWNER, is_temporary: true }])
      .mockResolvedValueOnce([{ share_mode: 'private', slug_suffix: 'abc234', title: 'T' }]);

    const res = await chatThreadSharingContractRouter.updateShareMode({
      req: reqAs(OWNER),
      params: { threadId: THREAD_ID },
      body: { shareMode: 'private' },
    } as never);

    expect(res.status).toBe(200);
  });

  it('fork refuses it, even for the owner, and copies nothing', async () => {
    accessLevelMock.mockResolvedValue('owner');
    queryMock.mockResolvedValueOnce([
      { title: 'Temporärer Chat', agent_id: 'a', thread_type: 'chat', is_temporary: true },
    ]);

    const res = await chatThreadSharingContractRouter.fork({
      req: reqAs(OWNER),
      params: { threadId: THREAD_ID },
      body: {},
    } as never);

    expect(res.status).toBe(403);
    expect(queryMock).toHaveBeenCalledTimes(1);
  });
});

describe('a friend thread is never shared, linked or copied (#6484)', () => {
  const FRIEND_ROW = { user_id: OWNER, is_temporary: false, friend_id: 'social' };

  it('shareWithGroup refuses it and writes no share', async () => {
    queryMock.mockResolvedValueOnce([FRIEND_ROW]);

    const res = await chatThreadSharingContractRouter.shareWithGroup({
      req: reqAs(OWNER),
      params: { threadId: THREAD_ID },
      body: { groupId: GROUP_ID, mode: 'write' },
    } as never);

    expect(res.status).toBe(403);
    expect(res.body).toEqual({ error: 'Ein Friend-Chat kann nicht geteilt oder kopiert werden.' });
    expect(queryMock).toHaveBeenCalledTimes(1);
    expect(canShareMock).not.toHaveBeenCalled();
  });

  it('updateShareMode refuses a link share and writes nothing', async () => {
    queryMock.mockResolvedValueOnce([FRIEND_ROW]);

    const res = await chatThreadSharingContractRouter.updateShareMode({
      req: reqAs(OWNER),
      params: { threadId: THREAD_ID },
      body: { shareMode: 'authenticated' },
    } as never);

    expect(res.status).toBe(403);
    expect(queryMock).toHaveBeenCalledTimes(1);
  });

  it('updateShareMode still lets it go back to private', async () => {
    queryMock
      .mockResolvedValueOnce([FRIEND_ROW])
      .mockResolvedValueOnce([{ share_mode: 'private', slug_suffix: 'abc234', title: 'T' }]);

    const res = await chatThreadSharingContractRouter.updateShareMode({
      req: reqAs(OWNER),
      params: { threadId: THREAD_ID },
      body: { shareMode: 'private' },
    } as never);

    expect(res.status).toBe(200);
  });

  it('fork refuses it, even for the owner, and copies nothing', async () => {
    accessLevelMock.mockResolvedValue('owner');
    queryMock.mockResolvedValueOnce([
      {
        title: 'Social Media',
        agent_id: 'a',
        thread_type: 'chat',
        is_temporary: false,
        friend_id: 'social',
      },
    ]);

    const res = await chatThreadSharingContractRouter.fork({
      req: reqAs(OWNER),
      params: { threadId: THREAD_ID },
      body: {},
    } as never);

    expect(res.status).toBe(403);
    expect(queryMock).toHaveBeenCalledTimes(1);
  });
});
