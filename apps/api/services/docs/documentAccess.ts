import { getPostgresInstance } from '../../database/services/PostgresService/PostgresService.js';
import { siteRoleForDocument } from '../sites/documentSiteRole.js';

import { GRANTED_BY_SHARE_LINK } from './constants.js';
import { type CollaborativeDocument, type PermissionEntry } from './types.js';

const db = getPostgresInstance();

export interface AccessResult {
  hasAccess: boolean;
  accessMethod: string;
}

export type DocumentAccessSubject = Pick<
  CollaborativeDocument,
  'id' | 'created_by' | 'permissions' | 'is_public' | 'share_mode'
>;

export function checkDirectAccess(document: DocumentAccessSubject, userId: string): AccessResult {
  const isOwner = document.created_by === userId;
  if (isOwner) return { hasAccess: true, accessMethod: 'owner' };

  if (document.is_public) return { hasAccess: true, accessMethod: 'public' };

  if (document.share_mode === 'authenticated') {
    return { hasAccess: true, accessMethod: 'authenticated' };
  }

  const hasDirectPerm = !!(document.permissions && document.permissions[userId]);
  if (hasDirectPerm) {
    return { hasAccess: true, accessMethod: `direct:${document.permissions?.[userId]?.level}` };
  }

  return { hasAccess: false, accessMethod: 'none' };
}

type GroupShare = {
  content_type: string;
  permissions: { read?: boolean; write?: boolean } | null;
};

/**
 * Das Projektrecht der Person an einem Dokument — über ALLE ihre Projekte, in denen
 * es liegt: lesen, sobald eine lesbare Freigabe besteht, schreiben, sobald eine davon
 * Schreibrecht gibt. Vorher nahm `LIMIT 1` ohne Reihenfolge irgendeine Zeile, und ein
 * Doc in zwei Projekten (lesen + schreiben) bekam zufällig eines der beiden Rechte.
 * Hocuspocus rechnet in `getGroupSharePermissions` (services/hocuspocus/src/auth.ts)
 * genauso; beide müssen gleich antworten.
 */
async function loadGroupShare(userId: string, documentId: string): Promise<GroupShare | null> {
  // bool_or über null Zeilen ist eine Zeile mit NULL = keine Freigabe.
  const rows = (await db.query(
    `SELECT bool_or((gcs.permissions->>'write')::boolean IS TRUE) AS doc_write,
            bool_or(gcs.content_type = 'collaborative_documents') AS via_document
       FROM group_content_shares gcs
     INNER JOIN group_memberships gm ON gm.group_id = gcs.group_id AND gm.user_id = $1 AND gm.is_active = TRUE
     INNER JOIN groups lg ON lg.id = gm.group_id AND lg.deleted_at IS NULL
     WHERE gcs.content_type IN ('collaborative_documents', 'canvas_template')
       AND gcs.content_id = $2
       AND COALESCE((gcs.permissions->>'read')::boolean, true) = true`,
    [userId, documentId]
  )) as { doc_write: boolean | null; via_document: boolean | null }[];
  const row = rows[0];
  if (!row || row.doc_write === null) return null;
  return {
    content_type: row.via_document ? 'collaborative_documents' : 'canvas_template',
    permissions: { read: true, write: row.doc_write },
  };
}

export async function checkGroupAccess(userId: string, documentId: string): Promise<AccessResult> {
  const share = await loadGroupShare(userId, documentId);

  if (share && share.permissions?.read !== false) {
    const method = share.content_type === 'canvas_template' ? 'group:template' : 'group:read';
    return { hasAccess: true, accessMethod: method };
  }

  return { hasAccess: false, accessMethod: 'none' };
}

export async function checkDocumentAccess(
  document: DocumentAccessSubject,
  userId: string
): Promise<AccessResult> {
  const direct = checkDirectAccess(document, userId);
  if (direct.hasAccess) return direct;

  const group = await checkGroupAccess(userId, document.id);
  if (group.hasAccess) return group;

  if (await siteRoleForDocument(document.id, userId)) {
    return { hasAccess: true, accessMethod: 'site' };
  }
  return group;
}

export interface DocumentWriteSubject {
  id: string;
  created_by: string | null;
  permissions: Record<string, { level?: string } | undefined> | null;
  is_public: boolean | null;
  share_mode: string | null;
  share_permission: string | null;
}

/**
 * The write rule the Hocuspocus connection enforces (`readOnly` in
 * services/hocuspocus/src/auth.ts `checkDocumentPermissions`), which has no
 * cross-package deps and keeps its own copy. Among the document's own rules the
 * first one that applies decides: owner, own permission entry, share link,
 * project share. The Website role of an article's doc is OR-ed on top: it can
 * only raise the right, so a „viewer“ entry does not lower it.
 *
 * `userId === null` is an anonymous reader: the connection's guest branch
 * (`authenticateAsGuest`) lets them in only on a public document and writes
 * unless the link is a viewer link.
 */
export async function canWriteDocument(
  doc: DocumentWriteSubject,
  userId: string | null
): Promise<boolean> {
  if (userId === null) {
    return (
      (doc.is_public === true || doc.share_mode === 'public') && doc.share_permission !== 'viewer'
    );
  }

  if (await canWriteByDocumentRules(doc, userId)) return true;

  const role = await siteRoleForDocument(doc.id, userId);
  return role === 'admin' || role === 'editor';
}

async function canWriteByDocumentRules(
  doc: DocumentWriteSubject,
  userId: string
): Promise<boolean> {
  if (doc.created_by === userId) return true;

  const entry = doc.permissions?.[userId];
  if (entry?.level) return entry.level !== 'viewer';

  if (doc.share_mode === 'authenticated' || doc.is_public) {
    return (doc.share_permission || 'editor') !== 'viewer';
  }
  if (entry) return false;

  const share = await loadGroupShare(userId, doc.id);
  return share !== null && share.permissions?.read !== false && share.permissions?.write === true;
}

export async function checkDocumentWriteAccess(
  documentId: string,
  userId: string
): Promise<boolean> {
  const rows = (await db.query(
    `SELECT id, created_by, permissions, is_public, share_mode, share_permission
     FROM collaborative_documents
     WHERE id = $1 AND is_deleted = false`,
    [documentId]
  )) as DocumentWriteSubject[];

  const doc = rows[0];
  return doc ? canWriteDocument(doc, userId) : false;
}

export function autoGrantSharePermission(
  document: Pick<
    CollaborativeDocument,
    'id' | 'created_by' | 'permissions' | 'share_mode' | 'share_permission'
  >,
  userId: string
): PermissionEntry | null {
  const isLinkShared = document.share_mode === 'authenticated' || document.share_mode === 'public';
  if (
    !isLinkShared ||
    document.created_by === userId ||
    (document.permissions && document.permissions[userId])
  ) {
    return null;
  }

  const entry: PermissionEntry = {
    level: document.share_permission || 'editor',
    granted_at: new Date().toISOString(),
    granted_by: GRANTED_BY_SHARE_LINK,
  };
  const permissionEntry = JSON.stringify({ [userId]: entry });

  db.query(
    `UPDATE collaborative_documents
     SET permissions = COALESCE(permissions, '{}')::jsonb || $1::jsonb,
         updated_at = CURRENT_TIMESTAMP
     WHERE id = $2
       AND NOT (COALESCE(permissions, '{}')::jsonb ? $3)`,
    [permissionEntry, document.id, userId]
  ).catch((err: unknown) => {
    const errMsg = err instanceof Error ? err.message : String(err);
    console.error('[Docs] Error auto-adding user to permissions:', errMsg);
  });
  return entry;
}

/**
 * Strip the collaborator ACL and internal Nextcloud (wolke_*) fields from a
 * document before returning it to a reader who is neither the owner nor an
 * editor. Such readers have no need for the full list of collaborator user IDs
 * or the sync metadata; the frontend `canEdit` check only needs the reader's
 * own permission entry plus created_by / share_mode / share_permission. Pass
 * userId === null for anonymous (public-link) readers — their permission map is
 * dropped entirely.
 */
export function redactDocumentForReader<T extends { created_by: string; permissions?: unknown }>(
  document: T,
  userId: string | null
): T {
  const perms = (document.permissions ?? null) as Record<string, { level?: string }> | null;
  const ownLevel = userId && perms ? perms[userId]?.level : undefined;
  const isPrivileged =
    document.created_by === userId || ownLevel === 'owner' || ownLevel === 'editor';
  if (isPrivileged) return document;

  const ownEntry = userId && perms ? perms[userId] : undefined;
  const redacted = { ...document } as Record<string, unknown>;
  redacted.permissions = ownEntry && userId ? { [userId]: ownEntry } : null;
  for (const key of Object.keys(redacted)) {
    if (key.startsWith('wolke_')) delete redacted[key];
  }
  return redacted as T;
}
