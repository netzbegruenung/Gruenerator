import { gunzipSync } from 'zlib';

import { blockNoteXmlToHtml } from '@gruenerator/hocuspocus';
import * as Y from 'yjs';

import { type CollaborativeDocument } from '../../database/schema/collaborative.js';
import { type YjsDocumentSnapshotRow } from '../../database/schema/yjs.js';
import { getPostgresInstance } from '../../database/services/PostgresService/PostgresService.js';
import { DOCS_SUBTYPES } from '../../routes/docs/constants.js';

export interface DocPreview {
  title: string;
  description: string;
}

const DEFAULT_DESCRIPTION = 'Kollaboratives Dokument auf Grünerator';
const CACHE_TTL = 5 * 60 * 1000;
// Decoding a Yjs snapshot per page view is not free; a link that is being
// passed around is opened in bursts.
const cache = new Map<string, { preview: DocPreview; expires: number }>();

/**
 * Title and opening text of a shared document, or null when a visitor without
 * a session may not know it exists. Text is only read for `public` documents;
 * a login-only document shows its title, as the document page itself does.
 */
export async function loadDocPreview(id: string): Promise<DocPreview | null> {
  const cached = cache.get(id);
  if (cached && cached.expires > Date.now()) return cached.preview;

  const db = getPostgresInstance();
  const rows = await db.query<
    Pick<CollaborativeDocument, 'id' | 'title' | 'share_mode' | 'document_subtype'>
  >(
    `SELECT d.id, d.title, d.share_mode, d.document_subtype
       FROM collaborative_documents d
      WHERE d.id = $1 AND d.is_deleted = false AND d.document_subtype = ANY($2::text[])
        AND (d.share_mode != 'private' OR d.is_public = true)`,
    [id, DOCS_SUBTYPES]
  );
  if (rows.length === 0) return null;
  const doc = rows[0];

  let description = DEFAULT_DESCRIPTION;
  if (doc.share_mode === 'public') {
    const snapshots = await db.query<Pick<YjsDocumentSnapshotRow, 'snapshot_data'>>(
      `SELECT snapshot_data
         FROM yjs_document_snapshots
        WHERE document_id = $1
        ORDER BY version DESC
        LIMIT 1`,
      [id]
    );
    if (snapshots.length > 0) {
      try {
        const ydoc = new Y.Doc();
        Y.applyUpdate(ydoc, gunzipSync(snapshots[0].snapshot_data));
        let text = blockNoteXmlToHtml(ydoc.getXmlFragment('document-store').toString());
        let prev = '';
        while (prev !== text) {
          prev = text;
          text = text.replace(/<[^>]+>/g, '');
        }
        text = text.replace(/\s+/g, ' ').trim();
        if (text.length > 0) description = text;
      } catch {
        // Not a BlockNote document (sheet, slides) or an unreadable snapshot.
      }
    }
  }

  const preview = { title: doc.title || 'Grünerator Docs', description };
  cache.set(id, { preview, expires: Date.now() + CACHE_TTL });
  return preview;
}
