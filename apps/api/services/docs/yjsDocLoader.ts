import { promisify } from 'util';
import { gunzip } from 'zlib';

import * as Y from 'yjs';

import { getPostgresInstance } from '../../database/services/PostgresService/PostgresService.js';

const gunzipAsync = promisify(gunzip);

/**
 * Load a Yjs document from PostgreSQL: newest snapshot plus the updates after
 * it, else all updates, else the gzipped seed in `collaborative_documents_init`
 * (a document nobody has opened yet has only that). `null` when none exists.
 */
export async function loadYjsDoc(documentId: string): Promise<Y.Doc | null> {
  const db = getPostgresInstance();
  const ydoc = new Y.Doc();
  let hasData = false;

  const snapshotResult = await db.query(
    `SELECT snapshot_data, created_at FROM yjs_document_snapshots
     WHERE document_id = $1 ORDER BY version DESC LIMIT 1`,
    [documentId]
  );

  if (snapshotResult.length > 0) {
    Y.applyUpdate(ydoc, await gunzipAsync(snapshotResult[0].snapshot_data as Buffer));
    hasData = true;

    const updates = await db.query(
      `SELECT update_data FROM yjs_document_updates
       WHERE document_id = $1 AND created_at > $2 ORDER BY created_at ASC`,
      [documentId, snapshotResult[0].created_at]
    );
    for (const row of updates) {
      Y.applyUpdate(ydoc, await gunzipAsync(row.update_data as Buffer));
    }
  } else {
    const updates = await db.query(
      `SELECT update_data FROM yjs_document_updates
       WHERE document_id = $1 ORDER BY created_at ASC`,
      [documentId]
    );
    for (const row of updates) {
      Y.applyUpdate(ydoc, await gunzipAsync(row.update_data as Buffer));
      hasData = true;
    }
  }

  if (!hasData) {
    const init = await db.query(
      `SELECT init_data FROM collaborative_documents_init WHERE document_id = $1`,
      [documentId]
    );
    const data = init[0]?.init_data as Buffer | null | undefined;
    if (data) {
      Y.applyUpdate(ydoc, await gunzipAsync(data));
      hasData = true;
    }
  }

  return hasData ? ydoc : null;
}
