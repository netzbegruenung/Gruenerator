/**
 * Der Schreiber gegen ein echtes PostgreSQL, mit dem echten Projekt-Tor
 * (`assertCanShareToGroup`): ein Doppelklick ergibt genau eine Freigabe und
 * eine Benachrichtigung, ein privater Agent wird erst nach dem Tor gehoben,
 * und das System-Projekt bleibt Instanz-Admins vorbehalten.
 *
 * Läuft nur mit `MIGRATIONS_TEST_DATABASE_URL` (CI-Job „Tests").
 */
import { randomUUID } from 'node:crypto';

import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { runMigrations } from '../../database/services/PostgresService/migrations.js';

import type { GroupShareWriterDeps } from './groupShareWriter.js';

const url = process.env.MIGRATIONS_TEST_DATABASE_URL;
let pool: pg.Pool;

const adapter = {
  get pool() {
    return pool;
  },
  ensureInitialized: async () => {},
  query: async (text: string, params?: unknown[]): Promise<unknown[]> =>
    (await pool.query<Record<string, unknown>>(text, params)).rows,
  queryOne: async (text: string, params?: unknown[]): Promise<unknown> =>
    (await pool.query<Record<string, unknown>>(text, params)).rows[0] ?? null,
};

vi.mock('../../database/services/PostgresService/PostgresService.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getPostgresInstance: () => adapter,
}));

const { assertCanShareToGroup } = await import('./groupMembership.js');
const {
  addGroupShare,
  GroupShareForbiddenError,
  removeGroupShare,
  removeMemberWolkeShares,
  restoreGroupShares,
  takeGroupShares,
} = await import('./groupShareWriter.js');

const { NextcloudShareManager } =
  await import('../../utils/integrations/nextcloud/shareManager.js');

const owner = randomUUID();
const outsider = randomUUID();
const group = randomUUID();
const foreignGroup = randomUUID();
const systemGroup = randomUUID();

const notifyShared = vi.fn();
const closeRoom = vi.fn(async () => {});
const deps = (): GroupShareWriterDeps => ({
  postgres: adapter as unknown as GroupShareWriterDeps['postgres'],
  assertCanShare: assertCanShareToGroup,
  getNotebookCollection: vi.fn(async () => null),
  updateNotebookCollection: vi.fn(async () => ({ success: true })),
  notifyShared,
  closeRoom,
});

async function newAgent(): Promise<string> {
  const id = randomUUID();
  await pool.query(
    `INSERT INTO user_agents (id, user_id, identifier, title, description, system_role, avatar,
       background_color, model, provider, params, opening_message, author, share_mode)
     VALUES ($1, $2, $3, 'Agent', '', '', '', '', 'm', 'mistral', '{}', '', 'Ada', 'private')`,
    [id, owner, `agent-${id.slice(0, 8)}`]
  );
  return id;
}

const sharesOf = async (contentId: string) =>
  (
    await pool.query(
      `SELECT group_id, permissions FROM group_content_shares WHERE content_id = $1`,
      [contentId]
    )
  ).rows;

const shareModeOf = async (id: string) =>
  (await pool.query('SELECT share_mode FROM user_agents WHERE id = $1', [id])).rows[0]?.share_mode;

describe.skipIf(!url)('groupShareWriter gegen Postgres', () => {
  const dbName = `gcswriter_${randomUUID().replace(/-/g, '')}`;
  const admin = new pg.Pool({ connectionString: url });

  beforeAll(async () => {
    await admin.query(`CREATE DATABASE ${dbName}`);
    const target = new URL(url!);
    target.pathname = `/${dbName}`;
    pool = new pg.Pool({ connectionString: target.toString() });
    expect(await runMigrations(pool)).toBe(true);
    await pool.query('INSERT INTO profiles (id, display_name) VALUES ($1, $2), ($3, $4)', [
      owner,
      'Ada',
      outsider,
      'Bea',
    ]);
    await pool.query(
      `INSERT INTO groups (id, name, created_by, is_system)
       VALUES ($1, 'KV Teststadt', $2, false), ($3, 'OV Fremd', $4, false),
              ($5, 'Grünerator', $2, true)`,
      [group, owner, foreignGroup, outsider, systemGroup]
    );
    await pool.query(
      `INSERT INTO group_memberships (group_id, user_id, role, is_active)
       VALUES ($1, $2, 'member', TRUE), ($3, $4, 'admin', TRUE), ($5, $2, 'member', TRUE)`,
      [group, owner, foreignGroup, outsider, systemGroup]
    );
  });

  afterAll(async () => {
    await pool?.end();
    await admin.query(`DROP DATABASE IF EXISTS ${dbName}`);
    await admin.end();
  });

  it('a double click yields one share and one notification', async () => {
    const agent = await newAgent();
    notifyShared.mockClear();
    const input = {
      userId: owner,
      groupId: group,
      contentType: 'user_agents' as const,
      contentId: agent,
      permissions: { read: true, write: false },
    };
    const results = await Promise.all([
      addGroupShare(input, deps()),
      addGroupShare(input, deps()),
      addGroupShare(input, deps()),
    ]);
    expect(results.filter((r) => r.created)).toHaveLength(1);
    expect(await sharesOf(agent)).toHaveLength(1);
    expect(notifyShared).toHaveBeenCalledTimes(1);
    expect(await shareModeOf(agent)).toBe('groups');
  });

  it('leaves a private agent private for a project the owner is not in', async () => {
    const agent = await newAgent();
    await expect(
      addGroupShare(
        {
          userId: owner,
          groupId: foreignGroup,
          contentType: 'user_agents',
          contentId: agent,
          permissions: { read: true, write: false },
        },
        deps()
      )
    ).rejects.toBeInstanceOf(GroupShareForbiddenError);
    expect(await shareModeOf(agent)).toBe('private');
    expect(await sharesOf(agent)).toHaveLength(0);
  });

  it('keeps the system project for instance admins', async () => {
    const agent = await newAgent();
    await expect(
      addGroupShare(
        {
          userId: owner,
          groupId: systemGroup,
          contentType: 'user_agents',
          contentId: agent,
          permissions: { read: true, write: false },
        },
        deps()
      )
    ).rejects.toBeInstanceOf(GroupShareForbiddenError);
    expect(await sharesOf(agent)).toHaveLength(0);
  });

  it('upserts the rights of a chat share and only then closes its room', async () => {
    const thread = randomUUID();
    const input = {
      userId: owner,
      groupId: group,
      contentType: 'chat_threads' as const,
      contentId: thread,
      onExisting: 'update-permissions' as const,
    };
    closeRoom.mockClear();
    await addGroupShare({ ...input, permissions: { read: true, write: false } }, deps());
    await addGroupShare({ ...input, permissions: { read: true, write: false } }, deps());
    expect(closeRoom).not.toHaveBeenCalled(); // same rights: nothing changed
    const changed = await addGroupShare(
      { ...input, permissions: { read: true, write: true } },
      deps()
    );
    expect(changed.created).toBe(false);
    expect(closeRoom).toHaveBeenCalledWith('chat_threads', thread);
    expect(await sharesOf(thread)).toEqual([
      { group_id: group, permissions: { read: true, write: true, collaborative: false } },
    ]);
  });

  it('removes a share, and a second removal finds nothing', async () => {
    const agent = await newAgent();
    await addGroupShare(
      {
        userId: owner,
        groupId: group,
        contentType: 'user_agents',
        contentId: agent,
        permissions: { read: true, write: false },
      },
      deps()
    );
    const target = { groupId: group, contentType: 'user_agents' as const, contentId: agent };
    expect(await removeGroupShare(target, deps())).toBe(true);
    expect(await removeGroupShare(target, deps())).toBe(false);
    expect(await sharesOf(agent)).toHaveLength(0);
  });

  describe('take and restore (undo of a disconnected Wolke link)', () => {
    async function sharedLink() {
      const contentId = randomUUID();
      await addGroupShare(
        {
          userId: owner,
          groupId: group,
          contentType: 'nextcloud_share_link',
          contentId,
          permissions: { read: true, write: false },
          note: 'Pressefotos',
        },
        deps()
      );
      const shareId = (
        await pool.query('SELECT id FROM group_content_shares WHERE content_id = $1', [contentId])
      ).rows[0].id as string;
      await pool.query('UPDATE group_content_shares SET pinned_at = now() WHERE id = $1', [
        shareId,
      ]);
      const [first, reply] = [randomUUID(), randomUUID()];
      await pool.query(
        `INSERT INTO group_share_comments (id, share_id, group_id, user_id, body, parent_id)
         VALUES ($1, $3, $4, $5, 'Danke', NULL), ($2, $3, $4, $5, 'Gern', $1)`,
        [first, reply, shareId, group, owner]
      );
      await pool.query(
        `INSERT INTO entity_reactions (user_id, emoji, group_share_id, group_comment_id)
         VALUES ($1, '🌻', $2, NULL), ($1, '👍', NULL, $3)`,
        [owner, shareId, first]
      );
      return { contentId, shareId };
    }

    const state = async (shareId: string) => ({
      share: (
        await pool.query('SELECT to_jsonb(s) AS row FROM group_content_shares s WHERE id = $1', [
          shareId,
        ])
      ).rows,
      comments: (
        await pool.query(
          'SELECT to_jsonb(c) AS row FROM group_share_comments c WHERE share_id = $1 ORDER BY body',
          [shareId]
        )
      ).rows,
      reactions: (
        await pool.query(
          `SELECT to_jsonb(r) AS row FROM entity_reactions r
            WHERE group_share_id = $1 OR group_comment_id IN
              (SELECT id FROM group_share_comments WHERE share_id = $1) ORDER BY emoji`,
          [shareId]
        )
      ).rows,
    });

    const target = (contentId: string) => ({
      contentType: 'nextcloud_share_link' as const,
      contentId,
      sharedByUserId: owner,
    });

    it('takes the share at once and puts it back with note, pin, thread and reactions', async () => {
      const { contentId, shareId } = await sharedLink();
      const before = await state(shareId);
      expect([before.comments.length, before.reactions.length]).toEqual([2, 2]);

      const snapshot = await takeGroupShares(target(contentId), deps());
      expect(await state(shareId)).toEqual({ share: [], comments: [], reactions: [] });

      notifyShared.mockClear();
      // Redis trägt JSON, nicht die Objekte des Treibers.
      const stored = JSON.parse(JSON.stringify(snapshot)) as typeof snapshot;
      expect(await restoreGroupShares(owner, stored, deps())).toBe(1);
      expect(await state(shareId)).toEqual(before);
      expect(notifyShared).not.toHaveBeenCalled();
    });

    it('leaves out a project the person has left in the meantime', async () => {
      const { contentId, shareId } = await sharedLink();
      const snapshot = await takeGroupShares(target(contentId), deps());
      const refused = { ...deps(), assertCanShare: vi.fn().mockRejectedValue(new Error('raus')) };
      expect(await restoreGroupShares(owner, snapshot, refused)).toBe(0);
      expect((await state(shareId)).share).toEqual([]);
    });
  });

  describe('Wolke connections and membership', () => {
    const join = (userId: string) =>
      pool.query(
        `INSERT INTO group_memberships (group_id, user_id, role, is_active)
         VALUES ($1, $2, 'member', TRUE)`,
        [group, userId]
      );

    async function sharerWithLink() {
      const [sharer, reader, linkId] = [randomUUID(), randomUUID(), randomUUID()];
      await pool.query(
        `INSERT INTO profiles (id, display_name, nextcloud_share_links)
         VALUES ($1, 'Cem', $3), ($2, 'Dana', '[]')`,
        [
          sharer,
          reader,
          JSON.stringify([
            {
              id: linkId,
              share_link: 'https://wolke.example/s/Abc',
              is_active: true,
              created_at: new Date().toISOString(),
            },
          ]),
        ]
      );
      await join(sharer);
      await join(reader);
      await addGroupShare(
        {
          userId: sharer,
          groupId: group,
          contentType: 'nextcloud_share_link',
          contentId: linkId,
          permissions: { read: true, write: false },
        },
        deps()
      );
      return { sharer, reader, linkId };
    }

    const visibleTo = async (userId: string) =>
      (await NextcloudShareManager.listLinksSharedWithUser(userId)).map((e) => e.link.id);

    it('lists a connection only while the sharer is a member', async () => {
      const { sharer, reader, linkId } = await sharerWithLink();
      expect(await visibleTo(reader)).toContain(linkId);
      expect(await NextcloudShareManager.listGroupSharesForLink(sharer, linkId)).toHaveLength(1);

      await pool.query('DELETE FROM group_memberships WHERE group_id = $1 AND user_id = $2', [
        group,
        sharer,
      ]);

      expect(await visibleTo(reader)).not.toContain(linkId);
      expect(await NextcloudShareManager.findAccessibleShareLink(reader, linkId)).toBeNull();
      expect(await NextcloudShareManager.listGroupSharesForLink(sharer, linkId)).toEqual([]);
    });

    it("removes only that person's Wolke shares of that project", async () => {
      const { sharer, linkId } = await sharerWithLink();
      const agent = await newAgent();
      await pool.query(
        `INSERT INTO group_content_shares (content_type, content_id, group_id, shared_by_user_id)
         VALUES ('user_agents', $1, $2, $3), ('nextcloud_share_link', $4, $5, $3),
                ('nextcloud_share_link', $6, $2, $7)`,
        [agent, group, sharer, linkId, foreignGroup, randomUUID(), owner]
      );
      const count = async () =>
        (
          await pool.query(
            `SELECT content_type, group_id, shared_by_user_id FROM group_content_shares
              WHERE shared_by_user_id = ANY($1)`,
            [[sharer, owner]]
          )
        ).rows;
      const before = await count();

      await removeMemberWolkeShares(group, sharer, deps());

      const after = await count();
      expect(after).toHaveLength(before.length - 1);
      expect(
        after.filter(
          (r) =>
            r.content_type === 'nextcloud_share_link' &&
            r.group_id === group &&
            r.shared_by_user_id === sharer
        )
      ).toEqual([]);
    });
  });
});
