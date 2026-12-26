import { gunzipSync } from 'zlib';

import { blockNoteToHtml } from '@gruenerator/hocuspocus';
import { escapeHtml } from '@gruenerator/shared/utils';
import { Router, type Request, type Response } from 'express';
import * as Y from 'yjs';

import { getPostgresInstance } from '../../database/services/PostgresService/PostgresService.js';
import { DOCS_SUBTYPES } from '../../services/docs/constants.js';
import { docHtmlToMarkdown, docHtmlToText } from '../../services/docs/docHtml.js';
import { setContentDisposition } from '../../utils/http/contentDisposition.js';

/**
 * Permission entry for a user on a document
 */
interface PermissionEntry {
  level: 'owner' | 'editor' | 'viewer';
  granted_at: string;
  granted_by?: string;
}

/**
 * Permissions object mapping user IDs to their permission entries
 */
interface DocumentPermissions {
  [userId: string]: PermissionEntry;
}

/**
 * Document row with permissions for export
 */
interface DocumentWithPermissions {
  id: string;
  title: string;
  permissions: DocumentPermissions | null;
  [key: string]: unknown;
}

/**
 * Y.js document snapshot row
 */
interface YjsSnapshotRow {
  snapshot_data: Buffer;
  [key: string]: unknown;
}

const router = Router();
const db = getPostgresInstance();

/**
 * @route   GET /api/docs/:id/export/html
 * @desc    Export document as HTML
 * @access  Private
 */
router.get('/:id/export/html', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const userId = req.user?.id;

    if (!userId) {
      return res.status(401).json({ error: 'User not authenticated' });
    }

    // Check if user has access to this document
    const documentResult = (await db.query(
      `SELECT id, title, permissions
       FROM collaborative_documents
       WHERE id = $1 AND is_deleted = false AND document_subtype = ANY($2::text[])`,
      [id, DOCS_SUBTYPES]
    )) as DocumentWithPermissions[];

    if (documentResult.length === 0) {
      return res.status(404).json({ error: 'Document not found' });
    }

    const document = documentResult[0];
    const permissions = document.permissions || {};

    if (!permissions[userId]) {
      return res.status(403).json({ error: 'Access denied' });
    }

    // Get latest Y.js snapshot
    const snapshotResult = (await db.query(
      `SELECT snapshot_data
       FROM yjs_document_snapshots
       WHERE document_id = $1
       ORDER BY version DESC
       LIMIT 1`,
      [id]
    )) as YjsSnapshotRow[];

    let content = '<p>Empty document</p>';

    if (snapshotResult.length > 0) {
      const decompressed = gunzipSync(snapshotResult[0].snapshot_data);
      const ydoc = new Y.Doc();
      Y.applyUpdate(ydoc, decompressed);

      // Get the prosemirror XML fragment
      const xmlFragment = ydoc.getXmlFragment('document-store');

      content = blockNoteToHtml(xmlFragment);
    }

    const html = `<!DOCTYPE html>
<html lang="de">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(document.title)}</title>
  <style>
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Oxygen, Ubuntu, Cantarell, sans-serif;
      line-height: 1.6;
      max-width: 800px;
      margin: 0 auto;
      padding: 2rem;
      color: #333;
    }
    h1, h2, h3, h4, h5, h6 {
      margin-top: 1.5rem;
      margin-bottom: 0.5rem;
    }
    a {
      color: #467832;
      text-decoration: none;
    }
    a:hover {
      text-decoration: underline;
    }
    code {
      background: #f4f4f4;
      padding: 0.2rem 0.4rem;
      border-radius: 3px;
      font-family: 'Courier New', monospace;
    }
    pre {
      background: #f4f4f4;
      padding: 1rem;
      border-radius: 4px;
      overflow-x: auto;
    }
    blockquote {
      border-left: 4px solid #467832;
      margin: 1rem 0;
      padding-left: 1rem;
      color: #666;
    }
  </style>
</head>
<body>
  <h1>${escapeHtml(document.title)}</h1>
  ${content}
</body>
</html>`;

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    setContentDisposition(res, `${document.title}.html`);
    return res.send(html);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    console.error('[Export] Error exporting HTML:', error);
    return res.status(500).json({ error: 'Failed to export document', details: message });
  }
});

/**
 * @route   GET /api/docs/:id/export/markdown
 * @desc    Export document as Markdown
 * @access  Private
 */
router.get('/:id/export/markdown', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const userId = req.user?.id;

    if (!userId) {
      return res.status(401).json({ error: 'User not authenticated' });
    }

    // Check if user has access to this document
    const documentResult = (await db.query(
      `SELECT id, title, permissions
       FROM collaborative_documents
       WHERE id = $1 AND is_deleted = false AND document_subtype = ANY($2::text[])`,
      [id, DOCS_SUBTYPES]
    )) as DocumentWithPermissions[];

    if (documentResult.length === 0) {
      return res.status(404).json({ error: 'Document not found' });
    }

    const document = documentResult[0];
    const permissions = document.permissions || {};

    if (!permissions[userId]) {
      return res.status(403).json({ error: 'Access denied' });
    }

    // Get latest Y.js snapshot
    const snapshotResult = (await db.query(
      `SELECT snapshot_data
       FROM yjs_document_snapshots
       WHERE document_id = $1
       ORDER BY version DESC
       LIMIT 1`,
      [id]
    )) as YjsSnapshotRow[];

    let content = 'Empty document';

    if (snapshotResult.length > 0) {
      const decompressed = gunzipSync(snapshotResult[0].snapshot_data);
      const ydoc = new Y.Doc();
      Y.applyUpdate(ydoc, decompressed);

      // Get the prosemirror XML fragment
      const xmlFragment = ydoc.getXmlFragment('document-store');
      const htmlContent = blockNoteToHtml(xmlFragment);

      // Convert to Markdown
      content = docHtmlToMarkdown(htmlContent);
    }

    const markdown = `# ${document.title}\n\n${content}`;

    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    setContentDisposition(res, `${document.title}.md`);
    return res.send(markdown);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    console.error('[Export] Error exporting Markdown:', error);
    return res.status(500).json({ error: 'Failed to export document', details: message });
  }
});

/**
 * @route   GET /api/docs/:id/export/text
 * @desc    Export document as plain text
 * @access  Private
 */
router.get('/:id/export/text', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const userId = req.user?.id;

    if (!userId) {
      return res.status(401).json({ error: 'User not authenticated' });
    }

    // Check if user has access to this document
    const documentResult = (await db.query(
      `SELECT id, title, permissions
       FROM collaborative_documents
       WHERE id = $1 AND is_deleted = false AND document_subtype = ANY($2::text[])`,
      [id, DOCS_SUBTYPES]
    )) as DocumentWithPermissions[];

    if (documentResult.length === 0) {
      return res.status(404).json({ error: 'Document not found' });
    }

    const document = documentResult[0];
    const permissions = document.permissions || {};

    if (!permissions[userId]) {
      return res.status(403).json({ error: 'Access denied' });
    }

    // Get latest Y.js snapshot
    const snapshotResult = (await db.query(
      `SELECT snapshot_data
       FROM yjs_document_snapshots
       WHERE document_id = $1
       ORDER BY version DESC
       LIMIT 1`,
      [id]
    )) as YjsSnapshotRow[];

    let content = 'Empty document';

    if (snapshotResult.length > 0) {
      const decompressed = gunzipSync(snapshotResult[0].snapshot_data);
      const ydoc = new Y.Doc();
      Y.applyUpdate(ydoc, decompressed);

      // Get the prosemirror XML fragment
      const xmlFragment = ydoc.getXmlFragment('document-store');
      const htmlContent = blockNoteToHtml(xmlFragment);

      content = docHtmlToText(htmlContent);
    }

    const text = `${document.title}\n\n${content}`;

    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    setContentDisposition(res, `${document.title}.txt`);
    return res.send(text);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    console.error('[Export] Error exporting text:', error);
    return res.status(500).json({ error: 'Failed to export document', details: message });
  }
});

export default router;
