/**
 * ts-rest contract router for /api/chat-service/threads
 *
 * Sole handler for the thread CRUD surface (list/create/update/delete,
 * per-thread settings, generate-title). Mounted in routes.ts via
 * mountThreadsContractRouter(app) ahead of the /api/chat-service router.
 * The former plain-Express threadsController was fully shadowed by this and
 * has been removed.
 */

import { threadsContract } from '@gruenerator/contracts';
import { sanitizeMentionTokens } from '@gruenerator/shared/utils';
import { createExpressEndpoints, initServer } from '@ts-rest/express';

import { CURRENT_PRODUCT } from '../../config/product.js';
import { getPostgresInstance } from '../../database/services/PostgresService.js';
import {
  deleteThreadRecallPoint,
  upsertThreadRecallPoint,
} from '../../services/chat/threadRecallEmbeddingService.js';
import { generateThreadTitle, threadNeedsTitle } from '../../services/chat/threadTitleService.js';
import {
  assertCanShareToGroup,
  assertCanUseProjectChats,
  SHARE_ADMINS_ONLY_MESSAGE,
} from '../../services/groups/groupMembership.js';
import { addGroupShare } from '../../services/groups/groupShareWriter.js';
import { ownsThreadSql, teamChatShareExistsSql } from '../../services/groups/projectThreadScope.js';
import { logContractValidationError } from '../../utils/contractValidationLogger.js';
import { createLogger } from '../../utils/logger.js';
import { toIsoString } from '../../utils/toIsoString.js';
import { ThreadId, UserId } from '../../utils/types/branded.js';

import { getThreadTabularFiles } from './services/attachmentPersistenceService.js';
import {
  applyCreatorQuickEdit,
  saveConfirmedAltText,
  saveReviewedCreatorSpec,
} from './services/sharepicEditService.js';
import { TEMPORARY_THREAD_TITLE } from './services/temporaryThread.js';
import { keepTemporaryThread, TEMPORARY_THREAD_GONE } from './services/temporaryThreadKeep.js';
import {
  canWriteThread,
  getThreadAccessLevel,
  isThreadOwner,
} from './services/threadAccessService.js';
import {
  getThreadSettings,
  insertThreadWithSlugRetry,
  updateThreadSettings,
} from './services/threadPersistenceService.js';
import { deleteThreadIfEmpty, trashThread } from './services/threadTrashService.js';

import type { UserProfile } from '../../services/user/types.js';
import type { Application, Request } from 'express';

const log = createLogger('threadsContractRouter');

// Pick, not Request: a contract with a typed (coerced number) query makes the
// ts-rest request no longer assignable to Express' string-only ParsedQs.
function getUserId(req: Pick<Request, 'user' | 'originalUrl' | 'headers'>): string {
  const user = req.user as UserProfile | undefined;
  if (!user?.id) {
    // This should never happen — the requireAuth middleware in routes.ts is
    // mounted ahead of this contract router and rejects unauthenticated
    // requests with 401. If we ever see this log, something has bypassed it.
    log.error(
      '[threadsContract] getUserId called with undefined req.user — middleware bypassed? url=%s, has_cookie=%s, has_auth=%s',
      req.originalUrl,
      req.headers.cookie ? 'yes' : 'no',
      req.headers.authorization ? 'yes' : 'no'
    );
    throw new Error('Authentication required (req.user undefined)');
  }
  return user.id;
}

const s = initServer();

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const threadsContractRouter = s.router(threadsContract, {
  list: async (args) => {
    try {
      const userId = getUserId(args.req);
      const statusFilter = args.query.status;
      const postgres = getPostgresInstance();

      const params: unknown[] = [userId, userId];
      let statusClause = '';
      if (statusFilter) {
        statusClause = ' AND COALESCE(status, $3) = $3';
        params.push(statusFilter);
      }

      // Opt-in paging / single lookup. None of these set = the whole list, as
      // shipped clients expect (F0).
      const { limit, before, threadId, slugSuffix } = args.query;
      let cursorClause = '';
      if (threadId) {
        params.push(threadId);
        cursorClause = ` AND t.id = $${params.length}::uuid`;
      }
      if (slugSuffix) {
        params.push(slugSuffix);
        cursorClause += ` AND t.slug_suffix = $${params.length}`;
      }
      // A „Temporärer Chat" is never listed. A lookup by id or slug still
      // returns it, or a reload and a deep link into the open thread break.
      // A friend thread (Grünerator Friends) has its own place in the sidebar,
      // so it is not listed under "Chats" either — same lookup exception. The
      // sidebar chat of a website lives in its editor only.
      if (!threadId && !slugSuffix) {
        cursorClause += ' AND t.is_temporary = false AND t.friend_id IS NULL AND t.site_id IS NULL';
      }
      // Keyset on (updated_at at millisecond precision, id): the cursor travels
      // as an ISO string, which cannot carry Postgres' microseconds, so both the
      // order and the comparison use the truncated value or rows would be
      // skipped or repeated at a page boundary.
      const paged = limit !== undefined || before !== undefined;
      if (before !== undefined) {
        const [cursorTime, cursorId] = before.split('|');
        if (
          !cursorTime ||
          Number.isNaN(Date.parse(cursorTime)) ||
          !cursorId ||
          !UUID_RE.test(cursorId)
        ) {
          return { status: 400 as const, body: { error: 'Invalid cursor' } };
        }
        params.push(cursorTime, cursorId);
        cursorClause += ` AND (date_trunc('milliseconds', t.updated_at), t.id) < ($${params.length - 1}::timestamptz, $${params.length}::uuid)`;
      }
      let limitClause = '';
      if (limit !== undefined) {
        params.push(limit);
        limitClause = ` LIMIT $${params.length}`;
      }

      const publicThread = CURRENT_PRODUCT.publicContent ? 't.is_public = true' : 'FALSE';
      const rows = await postgres.query(
        `SELECT t.id, t.user_id, t.agent_id, t.title, t.created_at, t.updated_at,
                COALESCE(t.status, 'regular') as status, COALESCE(t.thread_type, 'chat') as thread_type,
                t.notebook_collection_id, t.notebook_collection_ids,
                (SELECT g.id FROM groups g WHERE g.id = t.group_id AND g.deleted_at IS NULL) AS group_id,
                COALESCE(t.tags, '[]'::jsonb) as tags, t.slug_suffix, t.is_temporary, t.friend_id,
                (SELECT p.display_name FROM profiles p WHERE p.id = t.user_id) AS owner_name,
                EXISTS (
                  SELECT 1 FROM groups tg
                   WHERE tg.id = t.group_id AND tg.deleted_at IS NULL
                     AND COALESCE(tg.is_active, TRUE) = TRUE
                     AND ${teamChatShareExistsSql('t', 'tg.id')}
                ) AS team_shared,
                (
                  EXISTS (
                    SELECT 1 FROM group_content_shares sgcs
                     WHERE sgcs.content_type = 'chat_threads' AND sgcs.content_id = t.id::text
                       AND COALESCE((sgcs.permissions->>'read')::boolean, true) = true
                  )
                  OR COALESCE(t.permissions, '{}'::jsonb) <> '{}'::jsonb
                  OR COALESCE(t.share_mode, 'private') <> 'private'
                  OR ${publicThread}
                ) AS shared,
                CASE
                  WHEN ${ownsThreadSql('t', '$1')} THEN 'owner'
                  WHEN t.permissions ? $2::text THEN 'shared'
                  ELSE 'group'
                END as access_type,
                CASE
                  WHEN ${ownsThreadSql('t', '$1')} OR t.permissions ? $2::text OR ${publicThread} THEN false
                  ELSE NOT COALESCE((
                    SELECT bool_or(COALESCE((gcs.permissions->>'write')::boolean, true))
                    FROM group_content_shares gcs
                    INNER JOIN group_memberships gm ON gm.group_id = gcs.group_id AND gm.user_id::text = $1 AND gm.is_active = TRUE
                    INNER JOIN groups lg ON lg.id = gm.group_id AND lg.deleted_at IS NULL
                    WHERE gcs.content_type = 'chat_threads' AND gcs.content_id = t.id::text
                      AND COALESCE((gcs.permissions->>'read')::boolean, true) = true
                  ), true)
                END as read_only,
                m.content as last_msg_content, m.role as last_msg_role, m.created_at as last_msg_created_at,
                db.day::text as briefing_day, (db.opened_at IS NULL) as briefing_unread
         FROM chat_threads t
         LEFT JOIN daily_briefings db ON db.thread_id = t.id AND db.user_id::text = $1
         LEFT JOIN LATERAL (
           SELECT content, role, created_at
           FROM chat_messages
           WHERE thread_id = t.id
           ORDER BY created_at DESC
           LIMIT 1
         ) m ON true
         WHERE t.deleted_at IS NULL AND (
           ${ownsThreadSql('t', '$1')}
           OR t.permissions ? $2::text
           OR ${publicThread}
           OR t.id IN (
             SELECT gcs.content_id::uuid FROM group_content_shares gcs
             INNER JOIN group_memberships gm ON gm.group_id = gcs.group_id AND gm.user_id::text = $1 AND gm.is_active = TRUE
             INNER JOIN groups lg ON lg.id = gm.group_id AND lg.deleted_at IS NULL
             WHERE gcs.content_type = 'chat_threads'
               AND COALESCE((gcs.permissions->>'read')::boolean, true) = true
           )
         )${statusClause}${cursorClause}
         ORDER BY ${paged ? "date_trunc('milliseconds', t.updated_at) DESC, t.id DESC" : 't.updated_at DESC'}${limitClause}`,
        params
      );

      const threadsWithLastMessage = rows.map((row) => ({
        id: row.id as string,
        userId: row.user_id as string,
        agentId: row.agent_id as string,
        title: row.title as string,
        status: (row.status as string) || 'regular',
        threadType: (row.thread_type as string) || 'chat',
        notebookCollectionId: (row.notebook_collection_id as string) || null,
        notebookCollectionIds: (row.notebook_collection_ids as string[] | null) ?? null,
        groupId: (row.group_id as string) || null,
        tags: (row.tags as string[]) ?? [],
        slugSuffix: (row.slug_suffix as string) ?? null,
        accessType: (row.access_type as 'owner' | 'shared' | 'group') ?? null,
        readOnly: row.read_only === true,
        ownerName: (row.owner_name as string | null) ?? null,
        teamShared: row.team_shared === true,
        shared: row.shared === true,
        temporary: row.is_temporary === true,
        friendId: (row.friend_id as string | null) ?? null,
        createdAt: row.created_at as Date | string,
        updatedAt: row.updated_at as Date | string,
        user_id: row.user_id as string,
        agent_id: row.agent_id as string,
        created_at: row.created_at as Date | string,
        updated_at: row.updated_at as Date | string,
        // Keyed on the row, not its text: a turn in flight ends in a
        // placeholder with `content = NULL` (createPendingAssistantMessage),
        // and so does an aborted one. Reading that as "no messages" made the
        // client's empty-thread cleanup trash a live conversation (#5465).
        lastMessage: row.last_msg_created_at
          ? {
              content: (row.last_msg_content as string | null) ?? '',
              role: row.last_msg_role as string,
              created_at: row.last_msg_created_at as Date | string,
            }
          : null,
        briefing: row.briefing_day
          ? { day: row.briefing_day as string, unread: row.briefing_unread === true }
          : null,
      }));

      // Serialise Date fields → ISO strings for the wire (contract expects strings)
      const serialised = threadsWithLastMessage.map((t) => ({
        id: t.id,
        userId: t.userId,
        agentId: t.agentId,
        title: t.title ?? null,
        status: t.status,
        threadType: t.threadType,
        notebookCollectionId: t.notebookCollectionId ?? null,
        notebookCollectionIds: t.notebookCollectionIds,
        groupId: t.groupId ?? null,
        tags: t.tags,
        slugSuffix: t.slugSuffix,
        accessType: t.accessType,
        readOnly: t.readOnly,
        ownerName: t.ownerName,
        teamShared: t.teamShared,
        shared: t.shared,
        ...(t.temporary ? { temporary: true } : {}),
        ...(t.friendId ? { friendId: t.friendId } : {}),
        createdAt: toIsoString(t.createdAt),
        updatedAt: toIsoString(t.updatedAt),
        lastMessage: t.lastMessage
          ? {
              content: t.lastMessage.content,
              role: t.lastMessage.role,
              created_at: toIsoString(t.lastMessage.created_at),
            }
          : null,
        briefing: t.briefing,
      }));

      return { status: 200 as const, body: serialised };
    } catch (error) {
      log.error('Error fetching threads:', error);
      return { status: 500 as const, body: { error: 'Failed to fetch threads' } };
    }
  },

  create: async (args) => {
    try {
      const userId = getUserId(args.req);
      const { title, agentId, threadType, groupId, teamShared, temporary } = args.body;

      // A team chat is shared by definition; a temporary one must never be.
      if (temporary && teamShared) {
        return {
          status: 400 as const,
          body: {
            error: 'Ein temporärer Chat kann kein Team-Chat sein.',
            code: 'temporary_chat_not_shareable',
          },
        };
      }

      // Same gate as filing a thread afterwards (`update`): member of the
      // Projekt, not archived — no system group for non-admins. Die
      // Teilen-Richtlinie gilt hier nicht: eigene Chats sind kein Teilen.
      if (groupId != null) {
        try {
          await assertCanUseProjectChats(groupId, userId);
        } catch {
          return { status: 403 as const, body: { error: 'Kein Zugriff auf dieses Projekt.' } };
        }
        // Ein Team-Chat legt eine Freigabe an und braucht das Teilen-Recht:
        // vorab prüfen, damit „nur Admins" als 403 mit eigener Meldung ankommt
        // statt als 500 aus der Transaktion.
        if (teamShared) {
          try {
            await assertCanShareToGroup(groupId, userId);
          } catch (error) {
            // Nur die feste Richtlinien-Meldung geht raus, nie ein roher Fehlertext.
            const adminsOnly =
              error instanceof Error && error.message === SHARE_ADMINS_ONLY_MESSAGE;
            return {
              status: 403 as const,
              body: {
                error: adminsOnly ? SHARE_ADMINS_ONLY_MESSAGE : 'Kein Zugriff auf dieses Projekt.',
              },
            };
          }
        }
      }

      const postgres = getPostgresInstance();

      // „Für das Team": any Projekt, whatever its stored type. Checked after the
      // membership gate, so a stranger learns nothing about the Projekt.
      if (teamShared) {
        const kind =
          groupId != null
            ? await postgres.queryOne(
                `SELECT id FROM groups WHERE id = $1::uuid AND deleted_at IS NULL`,
                [groupId]
              )
            : null;
        if (!kind) {
          return {
            status: 400 as const,
            body: {
              error: 'Dieses Projekt gibt es nicht.',
              code: 'team_chat_needs_team_project',
            },
          };
        }
      }

      const insertSql = `INSERT INTO chat_threads (user_id, agent_id, title, thread_type, slug_suffix, group_id, is_temporary)
           VALUES ($1, $2, $3, $4, $5, $6::uuid, $7)
           RETURNING id, user_id, agent_id, title, slug_suffix, created_at, updated_at, COALESCE(thread_type, 'chat') as thread_type, is_temporary`;
      const insertParams = (slugSuffix: string) => [
        userId,
        agentId || 'gruenerator-universal',
        temporary ? TEMPORARY_THREAD_TITLE : (title ?? null),
        threadType || 'chat',
        slugSuffix,
        groupId ?? null,
        temporary === true,
      ];
      const result: Record<string, unknown>[] =
        teamShared && groupId != null
          ? // Whole transaction per attempt: a slug collision aborts it.
            await insertThreadWithSlugRetry((slugSuffix) =>
              postgres.transaction(async (client) => {
                const rows = (await client.query(insertSql, insertParams(slugSuffix)))
                  .rows as Record<string, unknown>[];
                await addGroupShare({
                  userId,
                  groupId,
                  contentType: 'chat_threads',
                  contentId: String(rows[0].id),
                  permissions: { read: true, write: true },
                  notify: false,
                  tx: client,
                });
                return rows;
              })
            )
          : await insertThreadWithSlugRetry((slugSuffix) =>
              postgres.query(insertSql, insertParams(slugSuffix))
            );

      const thread = result[0];
      return {
        status: 201 as const,
        body: {
          id: thread.id as string,
          userId: thread.user_id as string,
          agentId: thread.agent_id as string,
          title: (thread.title as string) ?? null,
          slugSuffix: (thread.slug_suffix as string) ?? null,
          createdAt: (thread.created_at as Date).toISOString(),
          updatedAt: (thread.updated_at as Date).toISOString(),
          ...(thread.is_temporary === true ? { temporary: true } : {}),
        },
      };
    } catch (error) {
      log.error('Error creating thread:', error);
      return { status: 500 as const, body: { error: 'Failed to create thread' } };
    }
  },

  update: async (args) => {
    try {
      const userId = getUserId(args.req);
      const { threadId, title, status, tags, groupId } = args.body;

      const postgres = getPostgresInstance();

      const existingThreads = await postgres.query(
        `SELECT id, user_id, COALESCE(status, 'regular') AS status FROM chat_threads WHERE id = $1 AND deleted_at IS NULL LIMIT 1`,
        [threadId]
      );

      if (existingThreads.length === 0) {
        return { status: 404 as const, body: { error: 'Thread not found' } };
      }

      if (!(await isThreadOwner(ThreadId(threadId), UserId(userId)))) {
        return { status: 403 as const, body: { error: 'Forbidden' } };
      }

      const previousStatus = existingThreads[0].status as string;

      // Filing into a Space: only into a group the user belongs to (personal or
      // team) and may share into — not the system group. null clears the home space.
      if (groupId != null) {
        try {
          await assertCanUseProjectChats(groupId, userId);
        } catch {
          return { status: 403 as const, body: { error: 'Kein Zugriff auf dieses Projekt.' } };
        }
      }

      const setClauses: string[] = ['updated_at = CURRENT_TIMESTAMP'];
      const params: unknown[] = [];
      let paramIdx = 1;

      if (title !== undefined) {
        setClauses.push(`title = $${paramIdx}`);
        params.push(title);
        paramIdx++;
      }

      if (status !== undefined) {
        setClauses.push(`status = $${paramIdx}`);
        params.push(status);
        paramIdx++;
      }

      if (tags !== undefined) {
        setClauses.push(`tags = $${paramIdx}::jsonb`);
        params.push(JSON.stringify(tags));
        paramIdx++;
      }

      if (groupId !== undefined) {
        setClauses.push(`group_id = $${paramIdx}::uuid`);
        params.push(groupId);
        paramIdx++;
      }

      params.push(threadId);

      const result = await postgres.query(
        `UPDATE chat_threads
         SET ${setClauses.join(', ')}
         WHERE id = $${paramIdx}
         RETURNING id, user_id, agent_id, title, COALESCE(status, 'regular') as status, created_at, updated_at`,
        params
      );

      if (result.length === 0) {
        return { status: 500 as const, body: { error: 'Failed to update thread' } };
      }

      const thread = result[0];

      // A recall point exists in Qdrant for exactly the regular threads, and
      // this is the only place that flips a thread between the two — so both
      // directions have to be carried here, or neither works. Archiving alone
      // leaves a point that `searchThreadRecall` (which filters on user_id, not
      // status) can hand a top-k slot to, only for `hydrateThreadsAsResults` to
      // drop the row again: the slot is spent on nothing. Deleting on archive
      // alone is the trap — `upsertThreadRecallPoint` refuses archived threads
      // outright, so nothing would ever rebuild the point and an unarchived
      // thread would stay invisible to semantic recall. Nothing is lost by
      // deleting: the point is derived from Postgres and is rebuilt from
      // scratch on the way back.
      //
      // Fire-and-forget: re-embedding costs a Mistral round-trip that must not
      // hold up the PATCH, and a Qdrant outage must not fail an archive.
      if (thread.status !== previousStatus) {
        const synced =
          thread.status === 'archived'
            ? deleteThreadRecallPoint(threadId)
            : upsertThreadRecallPoint(threadId);
        synced.catch((err) =>
          log.warn(`[threadsContract] Recall point sync failed for thread ${threadId}:`, err)
        );
      }

      return {
        status: 200 as const,
        body: {
          id: thread.id as string,
          userId: thread.user_id as string,
          agentId: thread.agent_id as string,
          title: (thread.title as string) ?? null,
          status: thread.status as string,
          createdAt: (thread.created_at as Date).toISOString(),
          updatedAt: (thread.updated_at as Date).toISOString(),
        },
      };
    } catch (error) {
      log.error('Error updating thread:', error);
      return { status: 500 as const, body: { error: 'Failed to update thread' } };
    }
  },

  delete: async (args) => {
    try {
      const userId = getUserId(args.req);
      const { threadId } = args.query;

      // A thread with messages moves to the Papierkorb; an empty one is
      // removed outright (see trashThread).
      const result =
        args.query.onlyIfEmpty === 'true'
          ? await deleteThreadIfEmpty(threadId, userId)
          : await trashThread(threadId, userId);
      if (result === 'not_empty') {
        return { status: 409 as const, body: { error: 'Thread has messages' } };
      }
      if (result === 'not_found') {
        return { status: 404 as const, body: { error: 'Thread not found' } };
      }
      if (result === 'forbidden') {
        return { status: 403 as const, body: { error: 'Forbidden' } };
      }

      return {
        status: 200 as const,
        body: { success: true as const, trashed: result === 'trashed' },
      };
    } catch (error) {
      log.error('Error deleting thread:', error);
      return { status: 500 as const, body: { error: 'Failed to delete thread' } };
    }
  },

  getSettings: async (args) => {
    try {
      const userId = getUserId(args.req);
      const { threadId } = args.params;

      const postgres = getPostgresInstance();
      const threads = await postgres.query(
        `SELECT user_id FROM chat_threads WHERE id = $1 AND deleted_at IS NULL LIMIT 1`,
        [threadId]
      );
      if (threads.length === 0) {
        return { status: 404 as const, body: { error: 'Thread not found' } };
      }
      if (!(await canWriteThread(ThreadId(threadId), UserId(userId)))) {
        return { status: 403 as const, body: { error: 'Forbidden' } };
      }

      const settings = await getThreadSettings(threadId);
      return {
        status: 200 as const,
        body: {
          customSystemPrompt: settings?.custom_system_prompt ?? null,
          customEnabledTools: settings?.custom_enabled_tools ?? null,
          roleRef: settings?.role_ref ?? null,
        },
      };
    } catch (error) {
      log.error('Error fetching thread settings:', error);
      return { status: 500 as const, body: { error: 'Failed to fetch thread settings' } };
    }
  },

  updateSettings: async (args) => {
    try {
      const userId = getUserId(args.req);
      const { threadId } = args.params;
      const { customSystemPrompt, customEnabledTools, roleRef } = args.body;

      // Prompt, tools and role are the owner's setup for everyone's turns.
      if ((await getThreadAccessLevel(ThreadId(threadId), UserId(userId))) !== 'owner') {
        return { status: 404 as const, body: { error: 'Thread not found or forbidden' } };
      }

      const updated = await updateThreadSettings(threadId, userId, {
        ...(customSystemPrompt !== undefined && { customSystemPrompt }),
        ...(customEnabledTools !== undefined && { customEnabledTools }),
        ...(roleRef !== undefined && { roleRef }),
      });

      if (!updated) {
        return { status: 404 as const, body: { error: 'Thread not found or forbidden' } };
      }

      return { status: 200 as const, body: { success: true as const } };
    } catch (error) {
      log.error('Error updating thread settings:', error);
      return { status: 500 as const, body: { error: 'Failed to update thread settings' } };
    }
  },

  generateTitle: async (args) => {
    try {
      const userId = getUserId(args.req);
      const { threadId } = args.params;

      log.info(`[generate-title] Endpoint hit for threadId=${threadId}, userId=${userId}`);
      const postgres = getPostgresInstance();

      const threads = await postgres.query(
        `SELECT id, user_id, is_temporary FROM chat_threads WHERE id = $1 AND deleted_at IS NULL LIMIT 1`,
        [threadId]
      );

      if (threads.length === 0) {
        log.warn(`[generate-title] Thread not found: ${threadId}`);
        return { status: 404 as const, body: { error: 'Thread not found' } };
      }

      if (!(await isThreadOwner(ThreadId(threadId), UserId(userId)))) {
        log.warn(
          `[generate-title] Forbidden — thread owner=${threads[0].user_id as string}, requester=${userId}`
        );
        return { status: 403 as const, body: { error: 'Forbidden' } };
      }

      // A „Temporärer Chat" never gets a generated title — not even after a
      // PATCH emptied its fixed one (`threadNeedsTitle` would say yes then).
      if (threads[0].is_temporary === true) {
        return {
          status: 202 as const,
          body: { status: 'skipped' as const, reason: 'temporary', title: null },
        };
      }

      const messages = await postgres.query(
        `SELECT role, content FROM chat_messages
         WHERE thread_id = $1
         ORDER BY created_at ASC
         LIMIT 4`,
        [threadId]
      );

      log.info(
        `[generate-title] Found ${messages.length} messages for thread ${threadId}:`,
        messages.map((m) => ({ role: m.role as string, contentLen: String(m.content).length }))
      );

      const userMsg = messages.find((m) => m.role === 'user');
      // An assistant row with no content yet is the streaming placeholder
      // (`createPendingAssistantMessage` inserts it with content NULL before the
      // model runs). Reading it produced the literal string "null" as the
      // answer, which extractFallbackTitle then rejected — the title request was
      // spent on nothing. Wait for the real row instead; persistAssistantResponse
      // names the thread anyway once the turn is finalized.
      const assistantMsg = messages.find(
        (m) => m.role === 'assistant' && String(m.content ?? '').trim().length > 0
      );

      if (!userMsg || !assistantMsg) {
        log.warn(
          `[generate-title] Skipping — userMsg=${!!userMsg}, assistantMsg=${!!assistantMsg}`
        );
        return {
          status: 202 as const,
          body: { status: 'skipped' as const, reason: 'insufficient messages', title: null },
        };
      }

      // A thread the user has named is finished business. Safe to check here
      // now that generated titles have a single writer: the client no longer
      // PATCHes its own heuristic title, so a title in this row really is one
      // somebody chose.
      if (!(await threadNeedsTitle(threadId))) {
        log.info(`[generate-title] Skipping — thread ${threadId} is already named`);
        return {
          status: 202 as const,
          body: { status: 'skipped' as const, reason: 'already named', title: null },
        };
      }

      log.info(`[generate-title] Calling generateThreadTitle for ${threadId}`);

      // Awaited only as far as the fallback title (one UPDATE, no model call) so
      // the answer can carry it: the client shows the title it gets back, which
      // is how a thread whose first message had no text of its own still gets a
      // real name in the sidebar without a reload. The AI refinement inside
      // stays fire-and-forget.
      // (Auto-tagging is triggered backend-side in persistAssistantResponse so
      // it covers every flow, not just this client-driven endpoint.)
      const title = await generateThreadTitle(
        threadId,
        sanitizeMentionTokens(String(userMsg.content), 'label'),
        String(assistantMsg.content)
      ).catch((err) => {
        log.warn(`[generate-title] Failed for thread ${threadId}:`, err);
        return null;
      });

      return { status: 202 as const, body: { status: 'accepted' as const, title } };
    } catch (error) {
      log.error('Error generating thread title:', error);
      return { status: 500 as const, body: { error: 'Failed to generate title' } };
    }
  },

  keep: async (args) => {
    try {
      const userId = getUserId(args.req);
      const result = await keepTemporaryThread(args.params.threadId, userId);
      if (result.status === 'not_found') {
        return { status: 404 as const, body: { error: TEMPORARY_THREAD_GONE } };
      }
      if (result.status === 'forbidden') {
        return { status: 403 as const, body: { error: 'Forbidden' } };
      }
      return {
        status: 200 as const,
        body: { threadId: args.params.threadId, title: result.title },
      };
    } catch (error) {
      log.error('Error keeping temporary thread:', error);
      return { status: 500 as const, body: { error: 'Failed to keep thread' } };
    }
  },

  getTabularFiles: async (args) => {
    try {
      const userId = getUserId(args.req);
      const { threadId } = args.params;

      const postgres = getPostgresInstance();
      const threads = await postgres.query(
        `SELECT user_id FROM chat_threads WHERE id = $1 AND deleted_at IS NULL LIMIT 1`,
        [threadId]
      );
      if (threads.length === 0) {
        return { status: 404 as const, body: { error: 'Thread not found' } };
      }
      if (!(await canWriteThread(ThreadId(threadId), UserId(userId)))) {
        return { status: 403 as const, body: { error: 'Forbidden' } };
      }

      const files = await getThreadTabularFiles(threadId);
      return { status: 200 as const, body: { files } };
    } catch (error) {
      log.error('Error fetching tabular files:', error);
      return { status: 500 as const, body: { error: 'Failed to fetch tabular files' } };
    }
  },

  saveReviewedSharepic: async (args) => {
    try {
      const userId = getUserId(args.req);
      const { threadId, variantId } = args.params;
      const access = await getThreadAccessLevel(ThreadId(threadId), UserId(userId));
      if (access !== 'owner' && access !== 'write') {
        return { status: 404 as const, body: { error: 'Thread not found' } };
      }
      const outcome = await saveReviewedCreatorSpec(threadId, variantId, args.body.creatorSpec);
      if (outcome === 'saved') return { status: 200 as const, body: { success: true as const } };
      if (outcome === 'not_found') {
        return { status: 404 as const, body: { error: 'Sharepic not found' } };
      }
      if (outcome === 'minted') {
        return { status: 409 as const, body: { error: 'Sharepic is already a canvas' } };
      }
      return { status: 400 as const, body: { error: 'The review must keep the design' } };
    } catch (error) {
      log.error('Error saving reviewed sharepic:', error);
      return { status: 500 as const, body: { error: 'Failed to save reviewed sharepic' } };
    }
  },

  saveSharepicAltText: async (args) => {
    try {
      const userId = getUserId(args.req);
      const { threadId, variantId } = args.params;
      const access = await getThreadAccessLevel(ThreadId(threadId), UserId(userId));
      if (access !== 'owner' && access !== 'write') {
        return { status: 404 as const, body: { error: 'Thread not found' } };
      }
      const outcome = await saveConfirmedAltText(threadId, variantId, args.body, userId);
      if (outcome === 'not_found') {
        return { status: 404 as const, body: { error: 'Sharepic not found' } };
      }
      return { status: 200 as const, body: { success: true as const } };
    } catch (error) {
      log.error('Error saving sharepic alt text:', error);
      return { status: 500 as const, body: { error: 'Failed to save alt text' } };
    }
  },

  quickEditSharepic: async (args) => {
    try {
      const userId = getUserId(args.req);
      const { threadId, variantId } = args.params;
      // Same people as the reviewed-spec write, but a reader is told so: the
      // panel opens the edit for anyone who sees the sharepic.
      const access = await getThreadAccessLevel(ThreadId(threadId), UserId(userId));
      if (access === 'none') return { status: 404 as const, body: { error: 'Thread not found' } };
      if (access !== 'owner' && access !== 'write') {
        return { status: 403 as const, body: { error: 'Insufficient permissions' } };
      }
      const outcome = await applyCreatorQuickEdit(threadId, variantId, userId, args.body);
      if (outcome.ok) {
        return {
          status: 200 as const,
          body: {
            creatorSpec: outcome.creatorSpec,
            attributions: outcome.attributions,
            ...(outcome.editorChangesDropped && { editorChangesDropped: true as const }),
            ...(outcome.followingCanvasId && { followingCanvasId: outcome.followingCanvasId }),
          },
        };
      }
      if (outcome.reason === 'not_found') {
        return { status: 404 as const, body: { error: 'Sharepic not found' } };
      }
      return { status: 422 as const, body: { error: outcome.message } };
    } catch (error) {
      log.error('Error in sharepic quick edit:', error);
      return { status: 500 as const, body: { error: 'Failed to save the sharepic edit' } };
    }
  },
});

/**
 * Mount the ts-rest contract router onto an Express app instance.
 * Call this from routes.ts ahead of the /api/chat-service router.
 */
export function mountThreadsContractRouter(app: Application): void {
  createExpressEndpoints(threadsContract, threadsContractRouter, app, {
    requestValidationErrorHandler: logContractValidationError(log, 'threadsContract'),
  });
}
