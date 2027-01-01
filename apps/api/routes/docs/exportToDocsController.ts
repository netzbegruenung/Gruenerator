import {
  exportToDocsBodySchema,
  replaceVisualBlocksWithText,
  type ExportToDocsResponse,
} from '@gruenerator/contracts';
import { Router, type Response } from 'express';
import { type z } from 'zod';

import { getPostgresInstance } from '../../database/services/PostgresService/PostgresService.js';
import { requireAuth } from '../../middleware/authMiddleware.js';
import { validateBody, type TypedRequest } from '../../middleware/validateBody.js';
import { COLLAB_SUBTYPES } from '../../services/docs/constants.js';
import { ensureHtml } from '../../services/docs/contentNormalization.js';
import { seedYjsStateSafe } from '../../services/docs/seedYjsState.js';
import {
  validateAndSanitizeHtml,
  extractTitleFromHtml,
} from '../../services/tiptap/contentConverter.js';

const router = Router();
const db = getPostgresInstance();

/**
 * @route   POST /api/docs/from-export
 * @desc    Create a collaborative document from exported content (HTML/Markdown)
 * @access  Private (requires authentication)
 */
router.post(
  '/from-export',
  requireAuth,
  validateBody(exportToDocsBodySchema),
  async (req: TypedRequest<z.infer<typeof exportToDocsBodySchema>>, res: Response) => {
    try {
      const { content, title, documentType } = req.body;
      const userId = req.user?.id;

      if (!userId) {
        return res.status(401).json({ error: 'User not authenticated' });
      }

      if (typeof content !== 'string' || content.length === 0) {
        return res.status(400).json({ error: 'Content is required' });
      }

      // A chat answer's visual blocks (```bars {…}) would land as JSON code.
      const htmlContent = ensureHtml(replaceVisualBlocksWithText(content));

      let sanitizedContent: string;
      try {
        sanitizedContent = validateAndSanitizeHtml(htmlContent);
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error);
        return res.status(400).json({ error: message });
      }

      const documentTitle = title || extractTitleFromHtml(sanitizedContent);

      const finalTitle = title || `${documentTitle} - ${new Date().toLocaleDateString('de-DE')}`;

      // Preserve the caller's document type as the subtype, but only if it is a
      // resolvable subtype — the resolve endpoint filters by COLLAB_SUBTYPES, so an
      // unknown value would make the freshly-created doc 404. Matches createDocument.
      const subtype =
        documentType && COLLAB_SUBTYPES.includes(documentType) ? documentType : 'blank';

      // Create document in database
      const result = await db.query(
        `INSERT INTO collaborative_documents
          (title, content, created_by, last_edited_by, document_subtype, is_public, permissions)
         VALUES ($1, $2, $3, $3, $4, false, $5)
         RETURNING *`,
        [
          finalTitle,
          sanitizedContent,
          userId,
          subtype,
          JSON.stringify({
            [userId]: {
              level: 'owner',
              granted_at: new Date().toISOString(),
            },
          }),
        ]
      );

      const document = result[0];

      await seedYjsStateSafe(document.id as string, sanitizedContent, 'Docs Export');

      console.log(
        `[Docs Export] User ${userId} created document ${document.id} from export (type: ${documentType || 'unknown'})`
      );

      const response: ExportToDocsResponse = {
        documentId: document.id as string,
        url: `/document/${document.id}`,
        success: true,
      };

      return res.status(201).json(response);
    } catch (error: unknown) {
      console.error('[Docs Export] Error creating document:', error);

      // Determine appropriate error response
      if (error instanceof Error && error.message?.includes('too large')) {
        return res.status(413).json({
          error: 'Content too large',
          message: 'The content exceeds the maximum size limit of 1MB',
        });
      }

      return res.status(500).json({
        error: 'Failed to create document',
        message: 'An error occurred while creating the document. Please try again.',
      });
    }
  }
);

export default router;
