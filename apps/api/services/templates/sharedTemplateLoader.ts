import { type ModerationState, type SharedTemplate } from '@gruenerator/contracts';

import { getPostgresInstance } from '../../database/services/PostgresService.js';

import { snapshotCanvasId } from './grueneratorVorlage.js';
import { resolveSharedTemplateAccess } from './sharedTemplateAccess.js';

interface TemplateRow {
  id: string;
  title: string;
  description: string | null;
  thumbnail_url: string | null;
  content_data: unknown;
  user_id: string | null;
  moderation: ModerationState;
  [key: string]: unknown;
}

interface SnapshotRow {
  share_mode: string | null;
  is_public: boolean | null;
  display_name: string | null;
  [key: string]: unknown;
}

export type SharedTemplateLookup =
  { kind: 'not_found' } | { kind: 'needs_login' } | { kind: 'ok'; data: SharedTemplate };

/**
 * The link-shared view of a Grünerator-Vorlage for one viewer (`null` =
 * nobody signed in). The one place that decides it, for the share page's API
 * and for its link preview.
 */
export async function loadSharedTemplate(
  id: string,
  viewerId: string | null
): Promise<SharedTemplateLookup> {
  const postgres = getPostgresInstance();
  await postgres.ensureInitialized();

  const template = await postgres.queryOne<TemplateRow>(
    `SELECT id, title, description, thumbnail_url, content_data, user_id, moderation
       FROM user_templates
      WHERE id = $1 AND type = 'template' AND deleted_at IS NULL`,
    [id],
    { table: 'user_templates' }
  );
  if (!template) return { kind: 'not_found' };
  const isOwner = viewerId !== null && viewerId === template.user_id;
  if (template.moderation === 'removed' && !isOwner) return { kind: 'not_found' };

  // Only Grünerator-Vorlagen carry a snapshot canvas. Canva links and
  // uploaded files have nothing to gate on and nothing to clone, so they
  // are simply not link-shareable.
  const canvasId = snapshotCanvasId(template.content_data);
  if (!canvasId) return { kind: 'not_found' };

  const snapshot = await postgres.queryOne<SnapshotRow>(
    `SELECT cd.share_mode, cd.is_public, p.display_name
       FROM collaborative_documents cd
       LEFT JOIN profiles p ON p.id = cd.created_by
      WHERE cd.id = $1 AND cd.document_subtype = 'canvas' AND cd.is_deleted = false`,
    [canvasId],
    { table: 'collaborative_documents' }
  );
  if (!snapshot) return { kind: 'not_found' };

  const access = resolveSharedTemplateAccess(snapshot, {
    isOwner,
    isAnonymous: viewerId === null,
  });
  if (access.kind === 'hidden') return { kind: 'not_found' };
  if (access.kind === 'needs_login') return { kind: 'needs_login' };

  return {
    kind: 'ok',
    data: {
      id: String(template.id),
      title: template.title,
      description: template.description,
      preview_image_url: template.thumbnail_url,
      canvas_id: canvasId,
      share_mode: access.shareMode,
      shared_by: snapshot.display_name,
    },
  };
}
