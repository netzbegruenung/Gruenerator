import { escapeHtml } from '@gruenerator/shared/utils';
import { Router, type Request, type Response } from 'express';

import { getPostgresInstance } from '../../database/services/PostgresService/PostgresService.js';
import { DOCS_SUBTYPES } from '../../services/docs/constants.js';
import { getDocumentHtml } from '../../services/docs/docContentService.js';
import { docHtmlToMarkdown, docHtmlToText } from '../../services/docs/docHtml.js';
import {
  checkDocumentAccess,
  type DocumentAccessSubject,
} from '../../services/docs/documentAccess.js';
import { setContentDisposition } from '../../utils/http/contentDisposition.js';

const router = Router();
const db = getPostgresInstance();

type Exportable =
  { status: 403 | 404; error: string } | { status: 200; title: string; html: string };

/** The document a person may read, with its current text ('' when it has none). */
async function loadExportable(id: string, userId: string): Promise<Exportable> {
  const rows = (await db.query(
    `SELECT id, title, created_by, permissions, is_public, share_mode
     FROM collaborative_documents
     WHERE id = $1 AND is_deleted = false AND document_subtype = ANY($2::text[])`,
    [id, DOCS_SUBTYPES]
  )) as Array<DocumentAccessSubject & { title: string }>;
  const document = rows[0];
  if (!document) return { status: 404, error: 'Document not found' };
  if (!(await checkDocumentAccess(document, userId)).hasAccess) {
    return { status: 403, error: 'Access denied' };
  }
  const { html } = await getDocumentHtml(document.id);
  return { status: 200, title: document.title, html };
}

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

    const document = await loadExportable(String(id), userId);
    if (document.status !== 200) {
      return res.status(document.status).json({ error: document.error });
    }
    const content = document.html ? document.html : '<p>Empty document</p>';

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

    const document = await loadExportable(String(id), userId);
    if (document.status !== 200) {
      return res.status(document.status).json({ error: document.error });
    }
    const content = document.html ? docHtmlToMarkdown(document.html) : 'Empty document';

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

    const document = await loadExportable(String(id), userId);
    if (document.status !== 200) {
      return res.status(document.status).json({ error: document.error });
    }
    const content = document.html ? docHtmlToText(document.html) : 'Empty document';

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
