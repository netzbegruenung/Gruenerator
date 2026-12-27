import { describe, it, expect, vi, beforeEach } from 'vitest';

import {
  createGroupForUser,
  joinGroupByToken,
  regenerateJoinToken,
  removeGroupMember,
  setGroupArchived,
  updateGroupInfo,
} from './groupMutations.js';

// --- mocked infra (lazy refs so vi.mock hoisting is safe) --------------------
const ensureInitialized = vi.fn();
const queryOne = vi.fn();
const exec = vi.fn();
const transaction = vi.fn();
const transactionQueryOne = vi.fn();
const transactionExec = vi.fn();
const notifyGroupMembers = vi.fn();
const query = vi.fn();
const checkMembership = vi.fn();
const dismissGroup = vi.fn();
const closeGroupCollabRooms = vi.fn();
const forgetProjectMemories = vi.fn();
const removeMemberWolkeShares = vi.fn();
const deleteFeed = vi.fn(async (..._args: unknown[]) => {});

vi.mock('../../database/services/PostgresService.js', () => ({
  getPostgresInstance: () => ({
    ensureInitialized: (...a: unknown[]) => ensureInitialized(...a),
    queryOne: (...a: unknown[]) => queryOne(...a),
    query: (...a: unknown[]) => query(...a),
    exec: (...a: unknown[]) => exec(...a),
    transaction: (fn: (client: unknown) => unknown) => transaction(fn),
    transactionQueryOne: (...a: unknown[]) => transactionQueryOne(...a),
    transactionExec: (...a: unknown[]) => transactionExec(...a),
  }),
}));
vi.mock('./groupShareWriter.js', () => ({
  removeMemberWolkeShares: (...a: unknown[]) => removeMemberWolkeShares(...a),
}));
vi.mock('./groupMembership.js', () => ({
  getPostgresAndCheckMembership: (...a: unknown[]) => checkMembership(...a),
}));
vi.mock('../notifications/NotificationService.js', () => ({
  dismissGroup: (...a: unknown[]) => dismissGroup(...a),
}));
vi.mock('../collab/collabRooms.js', () => ({
  closeGroupCollabRooms: (...a: unknown[]) => closeGroupCollabRooms(...a),
}));
vi.mock('../notifications/index.js', () => ({
  notifyGroupMembers: (...a: unknown[]) => notifyGroupMembers(...a),
}));
vi.mock('../calendar/ics/feedRepository.js', () => ({
  deleteFeed: (...a: unknown[]) => deleteFeed(...a),
}));
vi.mock('../memory/index.js', () => ({
  forgetProjectMemories: (...a: unknown[]) => forgetProjectMemories(...a),
}));

beforeEach(() => {
  vi.clearAllMocks();
  ensureInitialized.mockResolvedValue(undefined);
  notifyGroupMembers.mockResolvedValue(undefined);
  // Run the transaction body against a dummy client.
  transaction.mockImplementation((fn: (client: unknown) => unknown) => fn({}));
});

describe('createGroupForUser', () => {
  it('inserts the group + admin membership, trims the name and persists the description', async () => {
    transactionQueryOne.mockResolvedValue({
      id: 'g1',
      name: 'Klima-AG',
      description: 'desc',
      created_at: null,
      created_by: 'u1',
      join_token: 'tok',
      slug_suffix: 'ab12',
    });

    const group = await createGroupForUser('u1', { name: '  Klima-AG  ', description: 'desc' });

    expect(group.id).toBe('g1');
    const insertParams = transactionQueryOne.mock.calls[0][2] as unknown[];
    expect(insertParams[1]).toBe('Klima-AG'); // name trimmed
    expect(insertParams[2]).toBe('u1'); // created_by
    expect(insertParams[4]).toBe('desc'); // description persisted (old handler hard-coded null)
    expect(insertParams).toHaveLength(6); // no group_type param: always stored as 'standard'
    expect(transactionQueryOne.mock.calls[0][1]).toContain("'standard'");
    expect(transactionExec).toHaveBeenCalledWith(
      expect.anything(),
      expect.stringContaining('INSERT INTO group_memberships'),
      ['g1', 'u1', 'admin']
    );
  });

  it('defaults a missing description to null', async () => {
    transactionQueryOne.mockResolvedValue({
      id: 'g2',
      name: 'Ortsverband',
      description: null,
      created_at: null,
      created_by: 'u1',
      join_token: 'tok',
      slug_suffix: 'cd34',
    });

    await createGroupForUser('u1', { name: 'Ortsverband' });

    const insertParams = transactionQueryOne.mock.calls[0][2] as unknown[];
    expect(insertParams[4]).toBeNull();
  });
});

describe('joinGroupByToken', () => {
  it('lets a person join a project stored as personal (type does not matter)', async () => {
    queryOne
      .mockResolvedValueOnce({ id: 'g1', name: 'Solo' }) // getGroupByToken
      .mockResolvedValueOnce(null); // no membership yet
    const out = await joinGroupByToken('u2', 'tok', 'Mia');
    expect(out).toEqual({ group: { id: 'g1', name: 'Solo' }, alreadyMember: false });
    expect(exec).toHaveBeenCalledWith(expect.stringContaining('INSERT INTO group_memberships'), [
      'g1',
      'u2',
      'member',
    ]);
    expect(queryOne.mock.calls[0][0]).not.toContain('group_type');
  });

  it('returns null for an unknown token and does not write', async () => {
    queryOne.mockResolvedValueOnce(null); // getGroupByToken lookup
    const out = await joinGroupByToken('u1', 'bad', 'Mia');
    expect(out).toBeNull();
    expect(exec).not.toHaveBeenCalled();
    expect(notifyGroupMembers).not.toHaveBeenCalled();
  });

  it('is idempotent for an existing member (no insert, no notification)', async () => {
    queryOne
      .mockResolvedValueOnce({ id: 'g1', name: 'Klima' }) // getGroupByToken
      .mockResolvedValueOnce({ group_id: 'g1' }); // existing membership
    const out = await joinGroupByToken('u1', 'tok', 'Mia');
    expect(out).toEqual({ group: { id: 'g1', name: 'Klima' }, alreadyMember: true });
    expect(exec).not.toHaveBeenCalled();
    expect(notifyGroupMembers).not.toHaveBeenCalled();
  });

  it('inserts a member membership and notifies for a new join', async () => {
    queryOne
      .mockResolvedValueOnce({ id: 'g1', name: 'Klima' }) // getGroupByToken
      .mockResolvedValueOnce(null); // no existing membership
    exec.mockResolvedValue(undefined);

    const out = await joinGroupByToken('u1', 'tok', 'Mia');

    expect(out).toEqual({ group: { id: 'g1', name: 'Klima' }, alreadyMember: false });
    expect(exec).toHaveBeenCalledWith(expect.stringContaining('INSERT INTO group_memberships'), [
      'g1',
      'u1',
      'member',
    ]);
    expect(notifyGroupMembers).toHaveBeenCalledWith(
      expect.objectContaining({ groupId: 'g1', type: 'group_member_joined', excludeUserId: 'u1' })
    );
  });
});

describe('removeGroupMember', () => {
  const member = (user_id: string, role: string, created_by = 'creator') => ({
    user_id,
    role,
    created_by,
    name: 'Klima-AG',
  });
  const postgres = {
    query: (...a: unknown[]) => query(...a),
    exec: (...a: unknown[]) => exec(...a),
  };

  beforeEach(() => {
    checkMembership.mockResolvedValue({ postgres, isAdmin: true, isSystem: false });
    dismissGroup.mockResolvedValue(undefined);
    exec.mockResolvedValue({ changes: 1 });
    query.mockResolvedValue([
      member('creator', 'admin'),
      member('admin2', 'admin'),
      member('m1', 'member'),
    ]);
  });

  it('removes a plain member, closes collab rooms and clears their notifications', async () => {
    const out = await removeGroupMember('g1', 'admin2', 'm1');
    expect(out).toMatchObject({ status: 200, success: true, groupName: 'Klima-AG' });
    expect(exec).toHaveBeenCalledWith(expect.stringContaining('DELETE FROM group_memberships'), [
      'g1',
      'm1',
    ]);
    expect(closeGroupCollabRooms).toHaveBeenCalledWith('g1', 'm1');
    expect(dismissGroup).toHaveBeenCalledWith('group:g1', 'm1');
    // Projekt-Gedächtnis: the removed person's entries for this project go too.
    expect(forgetProjectMemories).toHaveBeenCalledWith('m1', 'g1');
    expect(deleteFeed).toHaveBeenCalledWith({ userId: 'm1', groupId: 'g1' });
    expect(removeMemberWolkeShares).toHaveBeenCalledWith('g1', 'm1');
  });

  it('renews the invite link, so the removed person cannot rejoin with the old one', async () => {
    queryOne.mockResolvedValue({ join_token: 'c'.repeat(32) });
    // A failed clean-up of the calendar link must not keep the old invite link alive.
    deleteFeed.mockRejectedValueOnce(new Error('down'));
    await removeGroupMember('g1', 'admin2', 'm1');
    expect(queryOne).toHaveBeenCalledWith(
      expect.stringContaining('UPDATE groups SET join_token'),
      ['g1', expect.stringMatching(/^[0-9a-f]{32}$/)],
      { table: 'groups' }
    );
  });

  it('requires admin rights (the membership gate throws for non-admins)', async () => {
    checkMembership.mockRejectedValue(new Error('Keine Berechtigung für diese Aktion.'));
    const out = await removeGroupMember('g1', 'm1', 'm2');
    expect(out.status).toBe(403);
    expect(exec).not.toHaveBeenCalled();
  });

  it('refuses to remove oneself', async () => {
    const out = await removeGroupMember('g1', 'admin2', 'admin2');
    expect(out.status).toBe(400);
    expect(checkMembership).not.toHaveBeenCalled();
    expect(exec).not.toHaveBeenCalled();
  });

  it('refuses in the system project', async () => {
    checkMembership.mockResolvedValue({ postgres, isAdmin: true, isSystem: true });
    const out = await removeGroupMember('g1', 'admin2', 'm1');
    expect(out.status).toBe(400);
    expect(exec).not.toHaveBeenCalled();
  });

  it('refuses to remove the creator', async () => {
    const out = await removeGroupMember('g1', 'admin2', 'creator');
    expect(out.status).toBe(400);
    expect(exec).not.toHaveBeenCalled();
  });

  it('refuses to remove the last admin', async () => {
    query.mockResolvedValue([member('x', 'admin', 'someone-else'), member('m1', 'member')]);
    const out = await removeGroupMember('g1', 'creator', 'x');
    expect(out).toMatchObject({
      status: 400,
      message: 'Der letzte Admin kann nicht entfernt werden.',
    });
    expect(exec).not.toHaveBeenCalled();
  });

  it('answers 404 for someone who is not a member', async () => {
    const out = await removeGroupMember('g1', 'admin2', 'ghost');
    expect(out.status).toBe(404);
    expect(exec).not.toHaveBeenCalled();
  });
});

describe('setGroupArchived', () => {
  const postgres = { exec: (...a: unknown[]) => exec(...a) };

  beforeEach(() => {
    checkMembership.mockResolvedValue({ postgres, isAdmin: true, isSystem: false });
    exec.mockResolvedValue({ changes: 1 });
  });

  it('archives and restores through the admin gate', async () => {
    expect(await setGroupArchived('g1', 'u1', true)).toMatchObject({ status: 200 });
    expect(checkMembership).toHaveBeenCalledWith('g1', 'u1', true);
    expect(exec.mock.calls[0][0]).toContain(
      'archived_at = COALESCE(archived_at, CURRENT_TIMESTAMP)'
    );
    await setGroupArchived('g1', 'u1', false);
    expect(exec.mock.calls[1][0]).toContain('archived_at = NULL');
  });

  it('closes the open collab rooms when archiving, not when restoring', async () => {
    closeGroupCollabRooms.mockClear();
    await setGroupArchived('g1', 'u1', true);
    expect(closeGroupCollabRooms).toHaveBeenCalledWith('g1', null);
    closeGroupCollabRooms.mockClear();
    await setGroupArchived('g1', 'u1', false);
    expect(closeGroupCollabRooms).not.toHaveBeenCalled();
  });

  it('never archives the system project', async () => {
    checkMembership.mockResolvedValue({ postgres, isAdmin: true, isSystem: true });
    expect(await setGroupArchived('g1', 'u1', true)).toMatchObject({ status: 400 });
    expect(exec).not.toHaveBeenCalled();
  });

  it('propagates the gate failure for non-admins', async () => {
    checkMembership.mockRejectedValue(new Error('Keine Berechtigung für diese Aktion.'));
    await expect(setGroupArchived('g1', 'u1', true)).rejects.toThrow('Berechtigung');
    expect(exec).not.toHaveBeenCalled();
  });
});

describe('updateGroupInfo colour', () => {
  const postgres = { exec: (...a: unknown[]) => exec(...a) };

  beforeEach(() => {
    exec.mockResolvedValue({ changes: 1 });
  });

  it('writes a palette colour and clears it with null', async () => {
    checkMembership.mockResolvedValue({ postgres, isAdmin: true });
    expect(await updateGroupInfo('g1', 'u1', { color: 'tanne' })).toMatchObject({ status: 200 });
    expect(exec.mock.calls[0][0]).toContain('color = $1');
    expect(exec.mock.calls[0][1]).toEqual(['tanne', 'g1']);
    await updateGroupInfo('g1', 'u1', { color: null });
    expect(exec.mock.calls[1][1]).toEqual([null, 'g1']);
  });

  it('leaves the colour alone when absent, and refuses non-admins', async () => {
    checkMembership.mockResolvedValue({ postgres, isAdmin: true });
    await updateGroupInfo('g1', 'u1', { name: 'Neu' });
    expect(exec.mock.calls[0][0]).not.toContain('color');
    checkMembership.mockResolvedValue({ postgres, isAdmin: false });
    expect(await updateGroupInfo('g1', 'u1', { color: 'gruen' })).toMatchObject({ status: 403 });
  });
});

describe('updateGroupInfo default widget layout', () => {
  const postgres = { exec: (...a: unknown[]) => exec(...a) };
  const layout = { main: ['workplace' as const], side: ['chats' as const] };

  beforeEach(() => {
    exec.mockResolvedValue({ changes: 1 });
  });

  it('stores the layout as JSON and clears it with null', async () => {
    checkMembership.mockResolvedValue({ postgres, isAdmin: true });
    await updateGroupInfo('g1', 'u1', { defaultWidgetLayout: layout });
    expect(exec.mock.calls[0][0]).toContain('default_widget_layout = $1::jsonb');
    expect(exec.mock.calls[0][1]).toEqual([JSON.stringify(layout), 'g1']);
    await updateGroupInfo('g1', 'u1', { defaultWidgetLayout: null });
    expect(exec.mock.calls[1][1]).toEqual([null, 'g1']);
  });

  it('refuses members who are not admins', async () => {
    checkMembership.mockResolvedValue({ postgres, isAdmin: false });
    expect(await updateGroupInfo('g1', 'u1', { defaultWidgetLayout: layout })).toMatchObject({
      status: 403,
    });
    expect(exec).not.toHaveBeenCalled();
  });
});

describe('regenerateJoinToken', () => {
  it('writes a fresh 32-hex token outside the system project and returns it', async () => {
    queryOne.mockImplementation(async (_sql: string, params: unknown[]) => ({
      join_token: params[1],
    }));
    const token = await regenerateJoinToken('g1');
    expect(token).toMatch(/^[0-9a-f]{32}$/);
    const [sql] = queryOne.mock.calls[0] as [string];
    expect(sql).toMatch(/deleted_at IS NULL/);
    expect(sql).toMatch(/is_system/);
    expect(await regenerateJoinToken('g1')).not.toBe(token);
  });

  it('returns null when no living project matched', async () => {
    queryOne.mockResolvedValue(null);
    expect(await regenerateJoinToken('gone')).toBeNull();
  });
});
