/**
 * ts-rest contract router for /api/docs (collaborative documents, permissions, sharing, group shares).
 *
 * Owns the migrated routes: getDocumentById, listDocuments, createDocument,
 * generateDocument, getChatThread, listPermissions, getShareSettings,
 * enableSharing, disableSharing, setSharePermission, setShareMode,
 * addGroupShare, updateGroupShare, updateDocument, deleteDocument. Replaces the
 * legacy share controller entirely; documentController.ts retains only
 * duplicate + save-as-template.
 *
 * Mount BEFORE the legacy docsRouter in routes.ts so ts-rest matches its own
 * routes first; unmatched paths fall through to the legacy router.
 *
 * ## Authentication
 * All routes require authentication. `requireAuth` middleware is applied at
 * the path prefix in routes.ts before this contract is mounted, so
 * `req.user` is always present. `getUserId()` throws when it is not (safety
 * guard only — should never fire in production).
 */

import { docsContract } from '@gruenerator/contracts';
import { createExpressEndpoints, initServer } from '@ts-rest/express';

import { CURRENT_PRODUCT } from '../../config/product.js';
import { getPostgresInstance } from '../../database/services/PostgresService.js';
import { aiObject } from '../../services/ai/generate.js';
import { viaLaxParser, withContent } from '../../services/ai/structuredParsing.js';
import { CANVAS_SUBTYPE, isVorlageSnapshotCanvas } from '../../services/canvas/canvasRepository.js';
import { closeCollabRooms } from '../../services/collab/hocuspocusInternal.js';
import {
  linkedArticleMessage,
  trashCollaborativeDocument,
  updateCollaborativeDocument,
  type QueryRunner,
} from '../../services/docs/CollaborativeDocumentService.js';
import {
  DOCS_LIST_WITH_PDF_SUBTYPES,
  DOCS_ONLY_SUBTYPES,
  DOCS_SUBTYPES,
  GRANTED_BY_SHARE_LINK,
  docListColumns,
  docsAccessWhere,
} from '../../services/docs/constants.js';
import {
  DOCUMENT_GENERATION_PROMPT,
  DOCUMENT_TOOL_SCHEMA,
  parseDocumentResponse,
  createDocumentWithContent,
} from '../../services/docs/DocGenerationService.js';
import { getDocPreview } from '../../services/docs/docPreview.js';
import {
  checkDocumentAccess,
  autoGrantSharePermission,
  redactDocumentForReader,
} from '../../services/docs/documentAccess.js';
import {
  CREATE_IN_GROUP_FORBIDDEN,
  type TxQuery,
  createInGroup,
} from '../../services/groups/createInGroup.js';
import { listShareTargetGroups } from '../../services/groups/groupMembership.js';
import { shareToPermissionLevel } from '../../services/groups/groupSharePermissions.js';
import {
  addGroupShare,
  GroupShareForbiddenError,
  removeGroupShare,
  setGroupSharePermissions,
} from '../../services/groups/groupShareWriter.js';
import { logContractValidationError } from '../../utils/contractValidationLogger.js';
import { createLogger } from '../../utils/logger.js';
import { ensureDocChatThread } from '../chat/services/threadPersistenceService.js';

import type { CollaborativeDocument } from '../../services/docs/types.js';
import type { UserProfile } from '../../services/user/types.js';
import type { Application, Request } from 'express';

const log = createLogger('docsContractRouter');
const db = getPostgresInstance();

// Adapter so CollaborativeDocumentService can run against the live pool while
// staying unit-testable with a mocked runner.
const runQuery: QueryRunner = <T>(sql: string, params?: unknown[]) =>
  db.query(sql, params) as Promise<T[]>;

/**
 * Extract the authenticated user id.
 * The requireAuth middleware in routes.ts ensures req.user is set before
 * this router is reached — this function is a safety guard only.
 */
function getUserId(req: Request): string {
  const user = req.user as UserProfile | undefined;
  if (!user?.id) {
    log.error(
      '[docsContract] getUserId called with undefined req.user — middleware bypassed? url=%s',
      req.originalUrl
    );
    throw new Error('Authentication required');
  }
  return user.id;
}

// ── Contract router ────────────────────────────────────────────────────────

const s = initServer();

export const docsContractRouter = s.router(docsContract, {
  getDocumentById: async (args) => {
    try {
      const userId = getUserId(args.req);
      const { id } = args.params;

      const result = (await db.query(
        `SELECT
          cd.*,
          p.display_name as creator_name,
          le.display_name as last_editor_name
         FROM collaborative_documents cd
         LEFT JOIN profiles p ON cd.created_by = p.id
         LEFT JOIN profiles le ON cd.last_edited_by = le.id
         WHERE
          cd.id = $1
          AND cd.document_subtype = ANY($2::text[])
          AND cd.is_deleted = false`,
        [id, DOCS_SUBTYPES]
      )) as CollaborativeDocument[];

      if (result.length === 0) {
        return { status: 404 as const, body: { error: 'Document not found' } };
      }

      const document = result[0];
      const { hasAccess } = await checkDocumentAccess(document, userId);

      if (!hasAccess) {
        return { status: 403 as const, body: { error: 'Access denied' } };
      }

      autoGrantSharePermission(document, userId);

      return { status: 200 as const, body: redactDocumentForReader(document, userId) };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      log.error('[docsContract.getDocumentById] Error:', error);
      return {
        status: 500 as const,
        body: { error: 'Failed to fetch document', details: message },
      };
    }
  },

  updateDocument: async (args) => {
    try {
      const userId = getUserId(args.req);
      const { id } = args.params;
      const { title, folder_id, content } = args.body;
      const result = await updateCollaborativeDocument(runQuery, id, userId, DOCS_ONLY_SUBTYPES, {
        title,
        folder_id,
        content,
      });
      if (result.status === 'not_found') {
        return { status: 404 as const, body: { error: 'Document not found' } };
      }
      if (result.status === 'forbidden') {
        return {
          status: 403 as const,
          body: { error: 'Insufficient permissions to edit document' },
        };
      }
      return { status: 200 as const, body: result.document as CollaborativeDocument };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      log.error('[docsContract.updateDocument] Error:', error);
      return {
        status: 500 as const,
        body: { error: 'Failed to update document', details: message },
      };
    }
  },

  deleteDocument: async (args) => {
    try {
      const userId = getUserId(args.req);
      const { id } = args.params;
      const result = await trashCollaborativeDocument(id, userId, DOCS_ONLY_SUBTYPES);
      if (result.status === 'not_found') {
        return { status: 404 as const, body: { error: 'Document not found' } };
      }
      if (result.status === 'forbidden') {
        return { status: 403 as const, body: { error: 'Only owners can delete documents' } };
      }
      if (result.status === 'linked_article') {
        return { status: 409 as const, body: { error: linkedArticleMessage(result) } };
      }
      return { status: 200 as const, body: { message: 'Document deleted successfully' } };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      log.error('[docsContract.deleteDocument] Error:', error);
      return {
        status: 500 as const,
        body: { error: 'Failed to delete document', details: message },
      };
    }
  },

  listMyGroups: async (args) => {
    try {
      const userId = getUserId(args.req);
      return { status: 200 as const, body: await listShareTargetGroups(userId) };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      log.error('[docsContract.listMyGroups] Error:', error);
      return {
        status: 500 as const,
        body: { error: 'Failed to fetch user groups', details: message },
      };
    }
  },

  listDocumentGroupShares: async (args) => {
    try {
      const userId = getUserId(args.req);
      const { id } = args.params;

      const doc = (await db.query(
        'SELECT created_by FROM collaborative_documents WHERE id = $1 AND is_deleted = false',
        [id]
      )) as { created_by: string }[];
      if (doc.length === 0) return { status: 404 as const, body: { error: 'Document not found' } };
      if (doc[0].created_by !== userId) {
        return {
          status: 403 as const,
          body: { error: 'Nur wem das Dokument gehört, kann es in Projekte teilen.' },
        };
      }

      const shares = (await db.query(
        `SELECT gcs.group_id, g.name as group_name, gcs.permissions, gcs.shared_at
         FROM group_content_shares gcs
         INNER JOIN groups g ON g.id = gcs.group_id AND g.deleted_at IS NULL
         WHERE gcs.content_type = 'collaborative_documents' AND gcs.content_id = $1
         ORDER BY gcs.shared_at DESC`,
        [id]
      )) as {
        group_id: string;
        group_name: string;
        permissions: { write?: boolean } | null;
        shared_at: string;
      }[];

      return {
        status: 200 as const,
        body: shares.map((s) => ({
          group_id: s.group_id,
          group_name: s.group_name,
          permission_level: shareToPermissionLevel(s.permissions),
          shared_at: s.shared_at,
        })),
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      log.error('[docsContract.listDocumentGroupShares] Error:', error);
      return {
        status: 500 as const,
        body: { error: 'Failed to fetch group shares', details: message },
      };
    }
  },

  removeGroupShare: async (args) => {
    try {
      const userId = getUserId(args.req);
      const { id, groupId } = args.params;

      const doc = (await db.query(
        'SELECT created_by FROM collaborative_documents WHERE id = $1 AND is_deleted = false',
        [id]
      )) as { created_by: string }[];
      if (doc.length === 0) return { status: 404 as const, body: { error: 'Document not found' } };
      if (doc[0].created_by !== userId) {
        return {
          status: 403 as const,
          body: { error: 'Nur wem das Dokument gehört, kann es aus Projekten nehmen.' },
        };
      }

      const removed = await removeGroupShare({
        groupId,
        contentType: 'collaborative_documents',
        contentId: id,
      });
      if (!removed)
        return {
          status: 404 as const,
          body: { error: 'Das Dokument liegt nicht in diesem Projekt.' },
        };

      return {
        status: 200 as const,
        body: { message: 'Document unshared from group successfully' },
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      log.error('[docsContract.removeGroupShare] Error:', error);
      return {
        status: 500 as const,
        body: { error: 'Failed to unshare document from group', details: message },
      };
    }
  },

  listPermissions: async (args) => {
    try {
      const userId = getUserId(args.req);
      const { id } = args.params;

      interface DocumentWithPermissions {
        id: string;
        created_by: string;
        // The DB constrains `level` to these three values; reflecting that here
        // satisfies the strict enum in permissionListEntrySchema.
        permissions: Record<
          string,
          { level: 'owner' | 'editor' | 'viewer'; granted_at: string; granted_by?: string | null }
        > | null;
        [key: string]: unknown;
      }
      interface ProfileRow {
        id: string;
        display_name: string | null;
        email: string | null;
        avatar_url: string | null;
        avatar_robot_id: string | null;
        [key: string]: unknown;
      }

      const docResult = (await db.query(
        'SELECT created_by, permissions FROM collaborative_documents WHERE id = $1 AND document_subtype = ANY($2::text[]) AND is_deleted = false',
        [id, DOCS_SUBTYPES]
      )) as DocumentWithPermissions[];

      if (docResult.length === 0) {
        return { status: 404 as const, body: { error: 'Document not found' } };
      }

      const document = docResult[0];
      const hasAccess =
        document.created_by === userId || (document.permissions && document.permissions[userId]);

      if (!hasAccess) {
        return { status: 403 as const, body: { error: 'Access denied' } };
      }

      const permissions = document.permissions || {};
      const userIds = Object.keys(permissions);

      if (userIds.length === 0) {
        return { status: 200 as const, body: [] };
      }

      const profilesResult = (await db.query(
        'SELECT id, display_name, email, avatar_url, avatar_robot_id FROM profiles WHERE id = ANY($1)',
        [userIds]
      )) as ProfileRow[];

      const permissionsList = profilesResult.map((profile) => ({
        type: 'user' as const,
        user_id: profile.id,
        display_name: profile.display_name,
        // Without public content a reader may be from another organisation:
        // only the document's creator sees other people's addresses.
        email:
          CURRENT_PRODUCT.publicContent || document.created_by === userId || profile.id === userId
            ? profile.email
            : null,
        avatar_url: profile.avatar_url,
        avatar_robot_id: profile.avatar_robot_id,
        permission_level: permissions[profile.id].level,
        granted_at: permissions[profile.id].granted_at,
        granted_by: permissions[profile.id].granted_by ?? null,
      }));

      const groupShares = (await db.query(
        `SELECT gcs.group_id, g.name AS group_name,
                gcs.permissions, gcs.shared_at,
                (SELECT COUNT(*)::int FROM group_memberships WHERE group_id = gcs.group_id) AS member_count
         FROM group_content_shares gcs
         JOIN groups g ON g.id = gcs.group_id AND g.deleted_at IS NULL
         WHERE gcs.content_type = 'collaborative_documents' AND gcs.content_id = $1`,
        [id]
      )) as Array<{
        group_id: string;
        group_name: string;
        permissions: { read?: boolean; write?: boolean };
        shared_at: string;
        member_count: number;
      }>;

      const groupEntries = groupShares.map((gs) => ({
        type: 'group' as const,
        group_id: gs.group_id,
        group_name: gs.group_name,
        permission_level: (gs.permissions?.write ? 'editor' : 'viewer') as 'editor' | 'viewer',
        shared_at: gs.shared_at,
        member_count: gs.member_count,
      }));

      return { status: 200 as const, body: [...permissionsList, ...groupEntries] };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      log.error('[docsContract.listPermissions] Error:', error);
      return {
        status: 500 as const,
        body: { error: 'Failed to list permissions', details: message },
      };
    }
  },

  disableSharing: async (args) => {
    try {
      const userId = getUserId(args.req);
      const { id } = args.params;

      interface ShareDocRow {
        id: string;
        created_by: string;
        permissions: Record<string, { level?: string }> | null;
        is_public: boolean;
        share_permission?: 'editor' | 'viewer' | null;
        share_mode?: 'private' | 'authenticated' | 'public' | null;
      }

      const result = (await db.query(
        `SELECT id, created_by, permissions, is_public, share_permission, share_mode
         FROM collaborative_documents
         WHERE id = $1 AND document_subtype = ANY($2::text[]) AND is_deleted = false`,
        [id, DOCS_SUBTYPES]
      )) as ShareDocRow[];

      if (result.length === 0) {
        return { status: 404 as const, body: { error: 'Document not found' } };
      }

      const doc = result[0];
      const perms = doc.permissions;
      const isOwner = doc.created_by === userId || perms?.[userId]?.level === 'owner';

      if (!isOwner) {
        return { status: 403 as const, body: { error: 'Only owners can manage sharing settings' } };
      }

      await db.query(
        `UPDATE collaborative_documents
         SET is_public = false,
             share_mode = 'private',
             permissions = (
               SELECT COALESCE(jsonb_object_agg(key, value), '{}'::jsonb)
               FROM jsonb_each(COALESCE(permissions, '{}'::jsonb))
               WHERE value->>'granted_by' IS DISTINCT FROM $2
             ),
             updated_at = CURRENT_TIMESTAMP
         WHERE id = $1`,
        [id, GRANTED_BY_SHARE_LINK]
      );
      void closeCollabRooms([id]);

      return {
        status: 200 as const,
        body: {
          is_public: false,
          share_permission: doc.share_permission ?? 'editor',
          share_mode: 'private',
        },
      };
    } catch (error) {
      log.error('[docsContract.disableSharing] Error:', error);
      return { status: 500 as const, body: { error: 'Failed to disable sharing' } };
    }
  },

  addGroupShare: async (args) => {
    try {
      const userId = getUserId(args.req);
      const { id } = args.params;
      const { group_id, permission_level } = args.body;
      const effectiveLevel = permission_level ?? 'viewer';

      const doc = (await db.query(
        'SELECT created_by, title FROM collaborative_documents WHERE id = $1 AND is_deleted = false',
        [id]
      )) as { created_by: string; title?: string }[];

      if (doc.length === 0) {
        return { status: 404 as const, body: { error: 'Document not found' } };
      }

      if (doc[0].created_by !== userId) {
        return {
          status: 403 as const,
          body: { error: 'Nur wem das Dokument gehört, kann es in Projekte teilen.' },
        };
      }

      // Own notification below (title + preview), so the writer's stays off.
      let created: boolean;
      try {
        ({ created } = await addGroupShare({
          userId,
          groupId: group_id,
          contentType: 'collaborative_documents',
          contentId: id,
          permissions: { read: true, write: effectiveLevel === 'editor' },
          notify: false,
        }));
      } catch (error) {
        if (!(error instanceof GroupShareForbiddenError)) throw error;
        return {
          status: 403 as const,
          body: { error: 'Du kannst in diesem Projekt nichts teilen.' },
        };
      }
      if (!created) {
        return {
          status: 409 as const,
          body: { error: 'Das Dokument liegt schon in diesem Projekt.' },
        };
      }

      // Fire-and-forget: notify group members
      const sharerName = (args.req.user as UserProfile | undefined)?.display_name || 'Jemand';
      const docTitle = doc[0].title || 'ein Dokument';
      // Preview fetched inside the fire-and-forget block so the 201 isn't blocked
      // on a full content-column read it never uses.
      import('../../services/notifications/index.js')
        .then(async ({ notifyGroupMembers }) => {
          const docPreview = await getDocPreview(id);
          return notifyGroupMembers({
            groupId: group_id,
            excludeUserId: userId,
            type: 'group_content_shared',
            title: 'Dokument geteilt',
            body: `${sharerName} hat „${docTitle}" geteilt`,
            actionUrl: `/office/${id}`,
            metadata: {
              documentId: id,
              groupId: group_id,
              docTitle,
              actorName: sharerName,
              ...(docPreview?.snippet ? { docPreview: docPreview.snippet } : {}),
            },
          });
        })
        .catch(() => {});

      return { status: 201 as const, body: { message: 'Document shared with group successfully' } };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      log.error('[docsContract.addGroupShare] Error:', error);
      return {
        status: 500 as const,
        body: { error: 'Failed to share document with group', details: message },
      };
    }
  },

  updateGroupShare: async (args) => {
    try {
      const userId = getUserId(args.req);
      const { id, groupId } = args.params;
      const { permission_level } = args.body;

      const doc = (await db.query(
        'SELECT created_by FROM collaborative_documents WHERE id = $1 AND is_deleted = false',
        [id]
      )) as { created_by: string }[];

      if (doc.length === 0) {
        return { status: 404 as const, body: { error: 'Document not found' } };
      }

      if (doc[0].created_by !== userId) {
        return {
          status: 403 as const,
          body: { error: 'Nur wem das Dokument gehört, kann die Rechte im Projekt ändern.' },
        };
      }

      const updated = await setGroupSharePermissions({
        groupId,
        contentType: 'collaborative_documents',
        contentId: id,
        permissions: { read: true, write: permission_level === 'editor' },
      });
      if (!updated) {
        return {
          status: 404 as const,
          body: { error: 'Das Dokument liegt nicht in diesem Projekt.' },
        };
      }

      return { status: 200 as const, body: { message: 'Group permission updated successfully' } };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      log.error('[docsContract.updateGroupShare] Error:', error);
      return {
        status: 500 as const,
        body: { error: 'Failed to update group permission', details: message },
      };
    }
  },

  getChatThread: async (args) => {
    try {
      const userId = getUserId(args.req);
      const { id } = args.params;

      const docs = (await db.query(
        `SELECT id, created_by, permissions, is_public, share_mode
         FROM collaborative_documents
         WHERE id = $1 AND is_deleted = false
         LIMIT 1`,
        [id]
      )) as CollaborativeDocument[];

      const doc = docs[0];
      if (!doc) {
        return { status: 404 as const, body: { error: 'Document not found' } };
      }

      const access = await checkDocumentAccess(doc, userId);
      if (!access.hasAccess) {
        return { status: 403 as const, body: { error: 'No access to document' } };
      }

      const thread = await ensureDocChatThread(id, doc.created_by);
      return { status: 200 as const, body: { threadId: thread.id } };
    } catch (error) {
      log.error('[docsContract.getChatThread] Error:', error);
      return { status: 500 as const, body: { error: 'Failed to resolve chat thread' } };
    }
  },

  createDocument: async (args) => {
    try {
      const userId = getUserId(args.req);
      const {
        title = 'Untitled Document',
        folder_id = null,
        document_subtype = 'blank',
        groupId = null,
      } = args.body;

      const subtype = DOCS_SUBTYPES.includes(document_subtype ?? 'blank')
        ? (document_subtype ?? 'blank')
        : 'blank';

      const insert = async (query: TxQuery) =>
        (
          await query(
            `INSERT INTO collaborative_documents
              (title, created_by, last_edited_by, document_subtype, folder_id, permissions, is_public)
             VALUES ($1, $2, $2, $3, $4, $5, false)
             RETURNING *`,
            [
              title,
              userId,
              subtype,
              // Im Projekt angelegt: kein Ordner der Person.
              groupId ? null : folder_id,
              JSON.stringify({
                [userId]: { level: 'owner', granted_at: new Date().toISOString() },
              }),
            ]
          )
        )[0] as unknown as CollaborativeDocument;

      const doc = groupId
        ? await createInGroup({ userId, groupId, insert })
        : await insert((text, params) => db.query(text, params));
      return { status: 201 as const, body: doc };
    } catch (error) {
      if (error instanceof GroupShareForbiddenError) {
        return { status: 403 as const, body: { error: CREATE_IN_GROUP_FORBIDDEN } };
      }
      const message = error instanceof Error ? error.message : String(error);
      log.error('[docsContract.createDocument] Error:', error);
      return {
        status: 500 as const,
        body: { error: 'Failed to create document', details: message },
      };
    }
  },

  generateDocument: async (args) => {
    try {
      const userId = getUserId(args.req);
      const { description } = args.body;

      if (description.trim().length < 3) {
        return {
          status: 400 as const,
          body: { error: 'Description is required (min 3 characters)' },
        };
      }

      // Same schema-enforced path the chat surface uses (createDocumentArtifact):
      // forced tool call + repair turn + truncation handling. Prompting for JSON
      // and parsing whatever came back made this route fail with a 500 whenever
      // the model wrapped its answer in prose or ran out of output budget.
      const docResult = await aiObject({
        lane: 'doc_generation',
        system: DOCUMENT_GENERATION_PROMPT,
        prompt: description.trim(),
        toolName: 'create_document',
        toolDescription: 'Erzeugt das Dokument als HTML mit Titel und subtype.',
        schema: DOCUMENT_TOOL_SCHEMA,
        validate: viaLaxParser(withContent(parseDocumentResponse), 'content fehlt oder ist leer'),
        temperature: 0.7,
        label: 'document',
      });

      // Every attempt failed: provider error, no tool call and no usable JSON,
      // a rejected structure (empty `content` is the validator's failure
      // signal), or an answer that stayed truncated through the repair turn.
      // Reported as an error rather than created anyway — an empty parse used
      // to become a blank document reported as a success (201).
      if (!docResult.ok) {
        log.warn(`[docsContract.generateDocument] Generation failed: ${docResult.error}`);
        return {
          status: 500 as const,
          body: {
            error: 'Failed to generate document',
            details: 'Das Modell lieferte keinen verwertbaren Dokumentinhalt.',
          },
        };
      }
      const generated = docResult.data;

      const document = await createDocumentWithContent(
        generated.title,
        generated.content,
        generated.subtype,
        userId,
        'ui'
      );

      return { status: 201 as const, body: document as unknown as CollaborativeDocument };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      log.error('[docsContract.generateDocument] Error:', error);
      return {
        status: 500 as const,
        body: { error: 'Failed to generate document', details: message },
      };
    }
  },

  listDocuments: async (args) => {
    try {
      const userId = getUserId(args.req);
      const limitParam = args.query.limit ? Number(args.query.limit) : NaN;
      const limit =
        Number.isFinite(limitParam) && limitParam > 0 ? Math.min(limitParam, 200) : null;

      const subtypes =
        args.query.include === 'pdf' ? DOCS_LIST_WITH_PDF_SUBTYPES : DOCS_ONLY_SUBTYPES;
      const params: unknown[] = [userId, userId, subtypes];
      const limitClause = limit ? `LIMIT $${params.push(limit)}` : '';

      const docColumns = docListColumns(args.query.preview === 'true');

      const result = (await db.query(
        `SELECT
          ${docColumns},
          p.display_name as creator_name,
          le.display_name as last_editor_name,
          CASE
            WHEN cd.created_by = $1 THEN 'owner'
            WHEN cd.permissions ? $2::text THEN 'direct'
            WHEN cd.id IN (
              SELECT gcs.content_id::uuid
              FROM group_content_shares gcs
              INNER JOIN group_memberships gm ON gm.group_id = gcs.group_id AND gm.user_id = $1 AND gm.is_active = TRUE
              INNER JOIN groups lg ON lg.id = gm.group_id AND lg.deleted_at IS NULL
              WHERE gcs.content_type = 'collaborative_documents'
                AND (gcs.permissions->>'read')::boolean IS NOT FALSE
            ) THEN 'group'
          END AS access_type,
          COALESCE(
            (SELECT json_agg(json_build_object('group_id', g.id, 'group_name', g.name))
             FROM group_content_shares gcs2
             INNER JOIN group_memberships gm2 ON gm2.group_id = gcs2.group_id AND gm2.user_id = $1
             INNER JOIN groups g ON g.id = gcs2.group_id AND g.deleted_at IS NULL
             WHERE gcs2.content_type = 'collaborative_documents'
               AND gcs2.content_id = cd.id::text
            ), '[]'::json
          ) AS group_shares
         FROM collaborative_documents cd
         LEFT JOIN profiles p ON cd.created_by = p.id
         LEFT JOIN profiles le ON cd.last_edited_by = le.id
         WHERE ${docsAccessWhere('$3', '$1')}
         ORDER BY cd.updated_at DESC
         ${limitClause}`,
        params
      )) as CollaborativeDocument[];

      return { status: 200 as const, body: result };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      log.error('[docsContract.listDocuments] Error:', error);
      return {
        status: 500 as const,
        body: { error: 'Failed to list documents', details: message },
      };
    }
  },

  getShareSettings: async (args) => {
    try {
      const userId = getUserId(args.req);
      const doc = await getOwnedShareRow(args.params.id, userId);
      if (doc.kind !== 'ok') return doc.response;

      return {
        status: 200 as const,
        body: {
          is_public: doc.row.is_public,
          share_permission: doc.row.share_permission ?? 'editor',
          share_mode: doc.row.share_mode ?? 'private',
        },
      };
    } catch (error) {
      log.error('[docsContract.getShareSettings] Error:', error);
      return { status: 500 as const, body: { error: 'Failed to fetch share settings' } };
    }
  },

  enableSharing: async (args) => {
    try {
      const userId = getUserId(args.req);
      const doc = await getOwnedShareRow(args.params.id, userId);
      if (doc.kind !== 'ok') return doc.response;
      if (await publicLinkForbidden(doc.row)) {
        return { status: 400 as const, body: { error: LOGIN_ONLY_ERROR } };
      }

      // Same safe default as setShareMode('public'): a freshly-public link is
      // view-only, otherwise 'public' + 'editor' (the column default) grants any
      // anonymous visitor write access over the WebSocket guest path.
      const currentPermission = doc.row.share_permission ?? 'editor';
      const nextPermission = linkPermissionFor(
        doc.row,
        true,
        doc.row.share_mode !== 'public' && currentPermission === 'editor'
          ? 'viewer'
          : currentPermission
      );

      await db.query(
        `UPDATE collaborative_documents
         SET is_public = true,
             share_mode = 'public',
             share_permission = $2,
             permissions = (
               SELECT COALESCE(jsonb_object_agg(key, value), '{}'::jsonb)
               FROM jsonb_each(COALESCE(permissions, '{}'::jsonb))
               WHERE value->>'granted_by' IS DISTINCT FROM $3
             ),
             updated_at = CURRENT_TIMESTAMP
         WHERE id = $1`,
        [args.params.id, nextPermission, GRANTED_BY_SHARE_LINK]
      );
      void closeCollabRooms([args.params.id]);

      return {
        status: 200 as const,
        body: {
          is_public: true,
          share_permission: nextPermission,
          share_mode: 'public',
        },
      };
    } catch (error) {
      log.error('[docsContract.enableSharing] Error:', error);
      return { status: 500 as const, body: { error: 'Failed to enable sharing' } };
    }
  },

  setSharePermission: async (args) => {
    try {
      const userId = getUserId(args.req);
      const doc = await getOwnedShareRow(args.params.id, userId);
      if (doc.kind !== 'ok') return doc.response;

      const permission = linkPermissionFor(
        doc.row,
        doc.row.share_mode === 'public' || doc.row.is_public,
        args.body.permission
      );
      // Strip auto-granted link permissions so the new link level takes effect
      // for everyone. Without this, users who opened the link while it was
      // 'editor' keep their persisted editor entry after a downgrade to
      // 'viewer' — the column change alone would not revoke their write access.
      // Open sessions are closed below and reconnect with the new level.
      await db.query(
        `UPDATE collaborative_documents
         SET share_permission = $1,
             permissions = (
               SELECT COALESCE(jsonb_object_agg(key, value), '{}'::jsonb)
               FROM jsonb_each(COALESCE(permissions, '{}'::jsonb))
               WHERE value->>'granted_by' IS DISTINCT FROM $3
             ),
             updated_at = CURRENT_TIMESTAMP
         WHERE id = $2`,
        [permission, args.params.id, GRANTED_BY_SHARE_LINK]
      );
      void closeCollabRooms([args.params.id]);

      return {
        status: 200 as const,
        body: {
          is_public: doc.row.is_public,
          share_permission: permission,
          share_mode: doc.row.share_mode ?? 'private',
        },
      };
    } catch (error) {
      log.error('[docsContract.setSharePermission] Error:', error);
      return { status: 500 as const, body: { error: 'Failed to update share permission' } };
    }
  },

  setShareMode: async (args) => {
    try {
      const userId = getUserId(args.req);
      const doc = await getOwnedShareRow(args.params.id, userId);
      if (doc.kind !== 'ok') return doc.response;

      const { mode } = args.body;
      if (mode === 'public' && (await publicLinkForbidden(doc.row))) {
        return { status: 400 as const, body: { error: LOGIN_ONLY_ERROR } };
      }
      const isPublic = mode === 'public';
      const currentPermission = doc.row.share_permission ?? 'editor';

      // A freshly-public link defaults to view-only: 'public' + 'editor' lets any
      // anonymous visitor write over the WebSocket (guest auth). Enabling public
      // editing must be a deliberate second action via setSharePermission.
      const nextPermission = linkPermissionFor(
        doc.row,
        mode === 'public',
        mode === 'public' && doc.row.share_mode !== 'public' && currentPermission === 'editor'
          ? 'viewer'
          : currentPermission
      );

      if (mode === 'authenticated') {
        await db.query(
          `UPDATE collaborative_documents
           SET share_mode = $1, is_public = $2, updated_at = CURRENT_TIMESTAMP
           WHERE id = $3`,
          [mode, isPublic, args.params.id]
        );
      } else {
        // Revoke auto-granted link permissions when changing away from / into a
        // link mode, so the effective link level is re-derived when the open
        // sessions reconnect (closed below).
        await db.query(
          `UPDATE collaborative_documents
           SET share_mode = $1,
               is_public = $2,
               share_permission = $5,
               permissions = (
                 SELECT COALESCE(jsonb_object_agg(key, value), '{}'::jsonb)
                 FROM jsonb_each(COALESCE(permissions, '{}'::jsonb))
                 WHERE value->>'granted_by' IS DISTINCT FROM $4
               ),
               updated_at = CURRENT_TIMESTAMP
           WHERE id = $3`,
          [mode, isPublic, args.params.id, GRANTED_BY_SHARE_LINK, nextPermission]
        );
      }
      // Any mode change can narrow access (e.g. public → authenticated drops
      // guests), and an open session keeps the rights it connected with.
      void closeCollabRooms([args.params.id]);

      return {
        status: 200 as const,
        body: {
          is_public: isPublic,
          share_permission: mode === 'authenticated' ? currentPermission : nextPermission,
          share_mode: mode,
        },
      };
    } catch (error) {
      log.error('[docsContract.setShareMode] Error:', error);
      return { status: 500 as const, body: { error: 'Failed to update share mode' } };
    }
  },
});

// ── Helpers ─────────────────────────────────────────────────────────────────

interface OwnedShareRow {
  id: string;
  created_by: string;
  permissions: Record<string, { level?: string }> | null;
  is_public: boolean;
  share_permission?: 'editor' | 'viewer' | null;
  share_mode?: 'private' | 'authenticated' | 'public' | null;
  document_subtype?: string | null;
}

type ShareLookupResult =
  | { kind: 'ok'; row: OwnedShareRow }
  | {
      kind: 'fail';
      response: { status: 403; body: { error: string } } | { status: 404; body: { error: string } };
    };

/**
 * Fetch a document and confirm the caller is the owner. Returns a tagged
 * union so handlers can early-return with the right ts-rest response shape.
 */
async function getOwnedShareRow(id: string, userId: string): Promise<ShareLookupResult> {
  const result = (await db.query(
    `SELECT id, created_by, permissions, is_public, share_permission, share_mode, is_deleted,
            document_subtype
     FROM collaborative_documents
     WHERE id = $1 AND document_subtype = ANY($2::text[]) AND is_deleted = false`,
    [id, DOCS_SUBTYPES]
  )) as OwnedShareRow[];

  if (result.length === 0) {
    return { kind: 'fail', response: { status: 404, body: { error: 'Document not found' } } };
  }

  const row = result[0];
  const isOwner = row.created_by === userId || row.permissions?.[userId]?.level === 'owner';

  if (!isOwner) {
    return {
      kind: 'fail',
      response: { status: 403, body: { error: 'Only owners can manage sharing settings' } },
    };
  }

  return { kind: 'ok', row };
}

const PDF_SUBTYPE = 'pdf';

const LOGIN_ONLY_ERROR =
  'Sharepics lassen sich nur mit Anmeldung teilen, nicht öffentlich.' as const;

/**
 * A plain sharepic never gets a public link — see {@link isVorlageSnapshotCanvas}. A PDF may,
 * but only read-only: guests get the bytes through /api/pdf-documents/public and a view-only
 * Hocuspocus session, and {@link linkPermissionFor} pins the stored permission to 'viewer'.
 */
async function publicLinkForbidden(row: OwnedShareRow): Promise<boolean> {
  return row.document_subtype === CANVAS_SUBTYPE && !(await isVorlageSnapshotCanvas(row.id));
}

/** A public PDF link is never writable, whatever was asked for. */
function linkPermissionFor<T extends string>(
  row: OwnedShareRow,
  publicLink: boolean,
  asked: T
): T | 'viewer' {
  return publicLink && row.document_subtype === PDF_SUBTYPE ? 'viewer' : asked;
}

/**
 * Mount the ts-rest docs contract router onto an Express app.
 * Call this from routes.ts BEFORE mounting the legacy docsRouter.
 *
 * `requireAuth` middleware MUST be applied at the /api/docs path prefix in
 * routes.ts before calling this function — all 5 routes require authentication.
 */
export function mountDocsContractRouter(app: Application): void {
  createExpressEndpoints(docsContract, docsContractRouter, app, {
    requestValidationErrorHandler: logContractValidationError(log, 'docsContract'),
  });
}
