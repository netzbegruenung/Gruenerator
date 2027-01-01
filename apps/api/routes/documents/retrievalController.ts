/**
 * Retrieval Controller - Document retrieval, stats, and delete operations
 *
 * Handles:
 * - GET /user - Get user documents with enrichment
 * - GET /combined-content - Get documents + texts in parallel
 * - GET /by-source/:sourceType - Filter by source type
 * - GET /stats - Get document statistics
 * - GET /:id/content - Get single document content
 * - DELETE /:id - Delete single document
 * - DELETE /bulk - Bulk delete documents
 */

import fs from 'fs';

import express, { type Router, type Response } from 'express';
import { z } from 'zod';

import {
  applyDefaultFilter,
  getSystemCollectionConfig,
  isRemoteCollection,
} from '../../config/systemCollectionsConfig.js';
import { NotebookQdrantHelper } from '../../database/services/NotebookQdrantHelper.js';
import { getPostgresInstance } from '../../database/services/PostgresService.js';
import { validateBody, type TypedRequest } from '../../middleware/validateBody.js';
import {
  documentOriginalsDir,
  originalResponseHeaders,
  resolveOriginalPath,
} from '../../services/document-services/documentOriginals.js';
import { DocumentSearchService } from '../../services/document-services/DocumentSearchService/index.js';
import { getPostgresDocumentService } from '../../services/document-services/PostgresDocumentService/index.js';
import { listProjectSharedContent } from '../../services/groups/projectSharedContent.js';
import { checkNotebookAccess } from '../../services/notebook/notebookAccess.js';
import { composeSourceText, resolveReaderSource } from '../../services/notebook/notebookSources.js';
import { notAvailableForRemote } from '../../services/notebook/remoteSources/errors.js';
import { systemOriginalText } from '../../services/notebook/systemNotebookSources.js';
import {
  findSystemPdfSource,
  loadSystemOriginal,
  type SystemPdfSource,
} from '../../services/notebook/systemOriginals.js';
import { getSystemMediaStorage } from '../../services/systemMedia/storage.js';
import { createLogger } from '../../utils/logger.js';
import { fromParam, type DocumentId } from '../../utils/types/branded.js';

import { enrichDocumentWithPreview } from './helpers.js';

import type { DocumentRequest } from './types.js';

const log = createLogger('documents:retrieval');
const router: Router = express.Router();

// Initialize services
const postgresDocumentService = getPostgresDocumentService();
const documentSearchService = new DocumentSearchService();
const notebookHelper = new NotebookQdrantHelper();

/**
 * GET /user - Get user documents with enrichment
 */
router.get('/user', async (req: DocumentRequest, res: Response): Promise<void> => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }

    // Get user's document mode preference (defaults to manual)
    const userMode = await postgresDocumentService.getUserDocumentMode(userId);

    const documents = await postgresDocumentService.getDocumentsBySourceType(userId, null);

    // Get first chunks from Qdrant for documents that need previews
    const documentIds = documents.map((doc) => doc.id);
    const firstChunksResult = await documentSearchService.getDocumentFirstChunks(
      userId,
      documentIds
    );
    const firstChunks = firstChunksResult.chunks || {};

    // Enrich with all content fields for frontend access
    const enrichedDocs = documents.map((doc) => enrichDocumentWithPreview(doc, firstChunks));

    // Sort documents by created_at
    enrichedDocs.sort(
      (a, b) =>
        new Date(b.created_at as string).getTime() - new Date(a.created_at as string).getTime()
    );

    res.json({
      success: true,
      data: enrichedDocs,
      meta: {
        count: enrichedDocs.length,
        userMode: userMode,
        source: 'postgres',
      },
      message: `Found ${enrichedDocs.length} documents`,
    });
  } catch (error) {
    log.error('[GET /user] Error:', error);
    res.status(500).json({
      success: false,
      message: (error as Error).message || 'Failed to fetch documents',
    });
  }
});

/**
 * GET /combined-content - Get combined user content (documents + texts) for improved performance
 */
router.get('/combined-content', async (req: DocumentRequest, res: Response): Promise<void> => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }

    log.debug(`[GET /combined-content] Fetching combined content for user: ${userId}`);

    // Fetch documents and texts in parallel for better performance
    const [documents, texts] = await Promise.all([
      postgresDocumentService.getDocumentsBySourceType(userId, null),
      postgresDocumentService.getUserTexts(userId),
    ]);

    // Get first chunks from Qdrant for documents that need previews
    const documentIds = documents.map((doc) => doc.id);
    const firstChunksResult = await documentSearchService.getDocumentFirstChunks(
      userId,
      documentIds
    );
    const firstChunks = firstChunksResult.chunks || {};

    // Enrich documents with all content fields for frontend access
    const enrichedDocs = documents.map((doc) => enrichDocumentWithPreview(doc, firstChunks));

    // Sort both documents and texts by created_at
    enrichedDocs.sort(
      (a, b) =>
        new Date(b.created_at as string).getTime() - new Date(a.created_at as string).getTime()
    );
    texts.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

    log.debug(
      `[GET /combined-content] Returning ${enrichedDocs.length} documents and ${texts.length} texts`
    );

    res.json({
      success: true,
      data: {
        documents: enrichedDocs,
        texts: texts,
      },
      meta: {
        documentCount: enrichedDocs.length,
        textCount: texts.length,
        totalCount: enrichedDocs.length + texts.length,
        source: 'postgres',
      },
      message: `Found ${enrichedDocs.length} documents and ${texts.length} texts`,
    });
  } catch (error) {
    log.error('[GET /combined-content] Error:', error);
    res.status(500).json({
      success: false,
      message: (error as Error).message || 'Failed to fetch combined content',
    });
  }
});

/**
 * GET /combined-content/shared - Files and saved texts others shared into the
 * user's Projekte, each with `shared_via_groups`. Separate from
 * `/combined-content` so the Wissen lists reading that endpoint keep showing
 * only the user's own content.
 */
router.get(
  '/combined-content/shared',
  async (req: DocumentRequest, res: Response): Promise<void> => {
    try {
      const userId = req.user?.id;
      if (!userId) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      const data = await listProjectSharedContent(userId, getPostgresInstance());
      res.json({ success: true, data });
    } catch (error) {
      log.error('[GET /combined-content/shared] Error:', error);
      res.status(500).json({ success: false, message: 'Failed to fetch shared content' });
    }
  }
);

/**
 * GET /by-source/:sourceType - Get documents by source type
 */
router.get(
  '/by-source/:sourceType',
  async (req: DocumentRequest<{ sourceType: string }>, res: Response): Promise<void> => {
    try {
      const { sourceType } = req.params;
      const userId = req.user?.id;
      if (!userId) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }

      // Validate source type
      if (sourceType && !['manual', 'wolke'].includes(sourceType)) {
        res.status(400).json({
          success: false,
          message: 'Invalid source type. Must be "manual" or "wolke"',
        });
        return;
      }

      const documents = await postgresDocumentService.getDocumentsBySourceType(
        userId,
        sourceType || null
      );
      const enriched = documents.map((doc) => enrichDocumentWithPreview(doc, {}));

      res.json({
        success: true,
        data: enriched,
        sourceType,
        count: enriched.length,
      });
    } catch (error) {
      log.error('[GET /by-source/:sourceType] Error:', error);
      res.status(500).json({
        success: false,
        message: (error as Error).message || 'Failed to get documents by source type',
      });
    }
  }
);

/**
 * GET /stats - Get document statistics
 */
router.get('/stats', async (req: DocumentRequest, res: Response): Promise<void> => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }

    const stats = await postgresDocumentService.getDocumentStats(userId);

    res.json({
      success: true,
      stats,
    });
  } catch (error) {
    log.error('[GET /stats] Error:', error);
    res.status(500).json({
      success: false,
      message: (error as Error).message || 'Failed to get document statistics',
    });
  }
});

/**
 * GET /:id/content - Get document content (PostgreSQL + Qdrant only)
 */
router.get(
  '/:id/content',
  async (req: DocumentRequest<{ id: string }>, res: Response): Promise<void> => {
    try {
      const id = fromParam<DocumentId>(req.params.id);
      const userId = req.user?.id;
      if (!userId) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }

      // Get document metadata from PostgreSQL
      const document = await postgresDocumentService.getDocumentById(id, userId);

      if (!document) {
        res.status(404).json({
          success: false,
          message: 'Document not found or access denied',
        });
        return;
      }

      // Get text content from Qdrant vectors
      let ocrText = '';
      try {
        log.debug(`[GET /:id/content] Fetching text from Qdrant for document ${id}`);
        const qdrantResult = await documentSearchService.getDocumentFullText(userId, id);
        if (qdrantResult.success && qdrantResult.fullText) {
          ocrText = qdrantResult.fullText;
          log.debug(
            `[GET /:id/content] Successfully retrieved ${qdrantResult.chunkCount} chunks from Qdrant for document ${id}`
          );
        } else {
          log.warn(`[GET /:id/content] No text found in Qdrant for document ${id}`);
        }
      } catch (qdrantError) {
        log.error(
          `[GET /:id/content] Error retrieving text from Qdrant for document ${id}:`,
          qdrantError
        );
        // Continue with empty text - don't fail the request
      }

      res.json({
        success: true,
        data: {
          id: document.id,
          title: document.title,
          filename: document.filename || null,
          status: document.status,
          vector_count: document.vector_count || 0,
          source_type: document.source_type,
          ocr_text: ocrText, // Always from Qdrant
          created_at: document.created_at,
        },
      });
    } catch (error) {
      log.error('[GET /:id/content] Error:', error);
      res.status(500).json({
        success: false,
        message: (error as Error).message || 'Failed to get document content',
      });
    }
  }
);

/**
 * Kern von GET /chunks und GET /:id/chunks: Chunks eines Dokuments für die
 * chunkweise Anzeige. Nutzerdokumente und Systemsammlungen (via ?collectionId=).
 */
async function respondWithDocumentChunks(
  req: DocumentRequest,
  res: Response,
  rawId: string
): Promise<void> {
  try {
    const id = fromParam<DocumentId>(rawId);
    const userId = req.user?.id;
    if (!userId) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }

    const collectionId = req.query.collectionId as string | undefined;
    const systemConfig = collectionId ? getSystemCollectionConfig(collectionId) : null;
    if (systemConfig && isRemoteCollection(systemConfig)) {
      res.status(404).json({ success: false, message: notAvailableForRemote(systemConfig.name) });
      return;
    }

    let documentTitle = 'Dokument';
    let ownerUserId = userId;
    // Manual uploads keep their file (documentOriginals.ts); scraped system
    // PDFs are fetched on first view (systemOriginals.ts). The panel shows
    // „PDF öffnen" for both and links to GET /:id/original.
    let original: { mimetype: string | null } | null = null;

    if (systemConfig) {
      const pdf = await findSystemPdfSource(systemConfig.qdrantCollection, id).catch(
        (error: unknown) => {
          log.warn(`[GET chunks] PDF source lookup failed for ${id}: ${String(error)}`);
          return null;
        }
      );
      original = pdf ? { mimetype: 'application/pdf' } : null;
    } else {
      // Zitate aus geteilten und öffentlichen Notebooks zeigen auf Quellen
      // fremder Eigentümer*innen — dieselbe Zugriffsregel wie der Reader.
      const source = await resolveReaderSource(
        { documentId: id, notebookId: collectionId ?? null, userId },
        { db: getPostgresInstance(), helper: notebookHelper, access: checkNotebookAccess }
      );
      if (!source) {
        res.status(404).json({ success: false, message: 'Document not found or access denied' });
        return;
      }
      documentTitle = source.title;
      ownerUserId = source.ownerUserId;
      original = source.original ? { mimetype: source.original.mimetype } : null;
    }

    const result = await documentSearchService.getDocumentChunks(
      ownerUserId,
      id,
      systemConfig ? { qdrantCollection: systemConfig.qdrantCollection } : undefined
    );
    if (!result.success) {
      res.status(404).json({ success: false, message: result.error || 'No chunks found' });
      return;
    }

    // Die Zitat-Seitenleiste zeigt das ganze Dokument als einen Text: das
    // gespeicherte Original (Nutzerdokument: `markdown_content`, System:
    // `full_text` auf Chunk 0), sonst die Verkettung der Chunks. Scheitert der
    // Abruf des Originals, bleibt die Verkettung — die Chunks liegen schon vor.
    const storedText = await (
      systemConfig
        ? documentSearchService
            .getSystemDocumentFullTextByUrl(
              systemConfig.qdrantCollection,
              id,
              applyDefaultFilter(systemConfig.id)
            )
            .then((full) => systemOriginalText(full, result.chunks))
        : getPostgresInstance()
            .query<{ markdown_content: string | null }>(
              'SELECT markdown_content FROM documents WHERE id = $1 AND deleted_at IS NULL',
              [id]
            )
            .then((rows) => rows[0]?.markdown_content ?? null)
    ).catch((error: unknown) => {
      log.warn(`[GET chunks] Stored text lookup failed for ${id}: ${String(error)}`);
      return null;
    });
    const fullText = composeSourceText(storedText, result.chunks);

    res.json({
      success: true,
      document_id: id,
      document_title: documentTitle,
      chunk_count: result.chunkCount,
      chunks: result.chunks,
      full_text: fullText.text,
      chunk_map: fullText.chunkMap,
      has_original: original !== null,
      original_mimetype: original?.mimetype ?? null,
    });
  } catch (error) {
    log.error('[GET chunks] Error:', error);
    res.status(500).json({
      success: false,
      message: (error as Error).message || 'Failed to get document chunks',
    });
  }
}

/**
 * GET /chunks?documentId=… — derselbe Abruf mit der Dokument-ID im
 * Query-String. URL-förmige IDs gescrapter Systemsammlungen überleben den
 * Pfad nicht: der Reverse-Proxy dekodiert %2F und merged Slashes, bevor
 * Express routet (beta, 03.09.2026); Query-Strings passieren unverändert.
 */
router.get('/chunks', async (req: DocumentRequest, res: Response): Promise<void> => {
  const documentId = req.query.documentId;
  if (typeof documentId !== 'string' || documentId.length === 0) {
    res.status(400).json({ success: false, message: 'documentId query parameter is required' });
    return;
  }
  await respondWithDocumentChunks(req, res, documentId);
});

/**
 * GET /:id/chunks - Get individual document chunks for chunk-level navigation.
 * Supports user documents and system collection documents via ?collectionId= param.
 */
router.get(
  '/:id/chunks',
  async (req: DocumentRequest<{ id: string }>, res: Response): Promise<void> => {
    await respondWithDocumentChunks(req, res, req.params.id);
  }
);

/**
 * GET /:id/original?notebookId= - The kept upload behind „Original öffnen".
 *
 * Plain Express, not ts-rest: the answer is a file stream and the target of a
 * link the browser opens itself (cookie auth), like `/api/share/:token/download`.
 * Same access rule as the reader; anything unreadable is a 404.
 */
router.get(
  '/:id/original',
  async (req: DocumentRequest<{ id: string }>, res: Response): Promise<void> => {
    const notFound = () => void res.status(404).json({ error: 'Document not found.' });
    try {
      const userId = req.user?.id;
      if (!userId) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      const notebookId = typeof req.query.notebookId === 'string' ? req.query.notebookId : null;
      const systemConfig = notebookId ? getSystemCollectionConfig(notebookId) : null;
      if (systemConfig) {
        if (isRemoteCollection(systemConfig)) return notFound();
        const pdf = await findSystemPdfSource(systemConfig.qdrantCollection, req.params.id);
        if (!pdf) return notFound();
        await sendSystemOriginal(res, pdf, req.params.id, notFound);
        return;
      }
      const source = await resolveReaderSource(
        { documentId: req.params.id, notebookId: notebookId || null, userId },
        { db: getPostgresInstance(), helper: notebookHelper, access: checkNotebookAccess }
      );
      const absolute = source?.original ? resolveOriginalPath(source.original.path) : null;
      if (!source?.original || !absolute) return notFound();
      const stat = await fs.promises.stat(absolute).catch(() => null);
      if (!stat?.isFile()) return notFound();

      res.set(originalResponseHeaders(source.original.filename, source.original.mimetype));
      // `root` + relative path: `send` rejects any dot segment in the path it
      // checks, and an absolute path under e.g. `.worktrees/` would 404.
      res.sendFile(
        source.original.path,
        {
          root: documentOriginalsDir(),
          cacheControl: false,
          // A private file: no shared cache may keep it.
          headers: { 'Cache-Control': 'private, no-cache' },
        },
        (err) => {
          if (!err || res.headersSent) return;
          log.warn(`[GET /:id/original] sendFile failed for ${req.params.id}: ${err.message}`);
          res.removeHeader('Content-Disposition');
          res.type('json');
          notFound();
        }
      );
    } catch (error) {
      log.error('[GET /:id/original] Error:', error);
      res.status(500).json({ error: 'Failed to load the original.' });
    }
  }
);

function pdfFilename(url: string): string {
  const last = new URL(url).pathname.split('/').pop() ?? '';
  let name: string;
  try {
    name = decodeURIComponent(last);
  } catch {
    name = last;
  }
  return /\.pdf$/i.test(name) ? name : 'dokument.pdf';
}

/**
 * A scraped system PDF. Same access rule as its chunks (login; the files are
 * public party documents). Range requests work for the stored copy, so the
 * viewer loads a long Wahlprogramm page by page.
 */
async function sendSystemOriginal(
  res: Response,
  pdf: SystemPdfSource,
  documentId: string,
  notFound: () => void
): Promise<void> {
  const original = await loadSystemOriginal(pdf).catch((error: unknown) => {
    log.warn(`[GET /:id/original] fetching ${pdf.url} failed: ${String(error)}`);
    return null;
  });
  if (!original) return notFound();

  res.set(originalResponseHeaders(pdfFilename(pdf.url), 'application/pdf'));
  if (original.kind === 'fresh') {
    res.set('Cache-Control', 'private, no-cache');
    res.send(original.bytes);
    return;
  }
  const absolute = getSystemMediaStorage().resolveLocalPath(original.key);
  if (!absolute) return notFound();
  res.sendFile(
    absolute,
    {
      // Content-addressed: the bytes behind this key never change.
      cacheControl: false,
      headers: { 'Cache-Control': 'private, max-age=86400' },
      // The key is ours and validated; only a dev checkout under `.worktrees/` has a dot segment.
      dotfiles: 'allow',
    },
    (err) => {
      if (!err || res.headersSent) return;
      log.warn(`[GET /:id/original] sendFile failed for ${documentId}: ${err.message}`);
      res.removeHeader('Content-Disposition');
      res.type('json');
      notFound();
    }
  );
}

const bulkDeleteSchema = z.object({
  ids: z.array(z.string()).min(1),
});

/**
 * DELETE /bulk - Move documents to the Papierkorb (see DELETE /:id)
 * Must be registered before DELETE /:id, which would otherwise capture "bulk" as an id.
 */
router.delete(
  '/bulk',
  validateBody(bulkDeleteSchema),
  async (req: TypedRequest<z.infer<typeof bulkDeleteSchema>>, res: Response): Promise<void> => {
    log.debug('[DELETE /bulk] BULK DELETE ROUTE HIT - Route is accessible');
    log.debug('[DELETE /bulk] Request method:', req.method);
    log.debug('[DELETE /bulk] Request URL:', req.originalUrl);
    log.debug('[DELETE /bulk] User authenticated:', !!req.user);
    log.debug('[DELETE /bulk] User ID:', req.user?.id);
    log.debug('[DELETE /bulk] Request body:', JSON.stringify(req.body, null, 2));

    try {
      const { ids } = req.body;
      const userId = req.user?.id;
      if (!userId) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }

      log.debug(
        `[DELETE /bulk] Bulk delete request for ${ids.length} documents from user ${userId}`
      );
      log.debug('[DELETE /bulk] Document IDs to delete:', ids);

      const deletedIds = await postgresDocumentService.trashDocuments(ids, userId);
      const deleteResult = { deletedCount: deletedIds.length, deletedIds };

      log.debug(`[DELETE /bulk] Moved ${deleteResult.deletedCount} documents to the Papierkorb`);

      res.json({
        success: true,
        message: `Bulk delete completed: ${deleteResult.deletedCount} of ${ids.length} documents deleted successfully`,
        deleted_count: deleteResult.deletedCount,
        failed_ids: ids.filter((id) => !deleteResult.deletedIds.includes(id)),
        total_requested: ids.length,
        deleted_ids: deleteResult.deletedIds,
        vector_cleanup: {
          // Vectors stay until the purge.
          vectors_deleted: 0,
          total_documents: deleteResult.deletedIds.length,
        },
      });
    } catch (error) {
      log.error('[DELETE /bulk] Error in bulk delete:', error);
      res.status(500).json({
        success: false,
        message: (error as Error).message || 'Failed to perform bulk delete',
      });
    }
  }
);

/**
 * DELETE /:id - Move a document to the Papierkorb. Its vectors and notebook
 * links stay until the purge; readers hide it meanwhile.
 */
router.delete(
  '/:id',
  async (req: DocumentRequest<{ id: string }>, res: Response): Promise<void> => {
    try {
      const id = fromParam<DocumentId>(req.params.id);
      const userId = req.user?.id;
      if (!userId) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }

      // Ownership check included; throws "not found" otherwise.
      await postgresDocumentService.trashDocument(id, userId);

      res.json({
        success: true,
        message: 'Document deleted successfully',
      });
    } catch (error) {
      log.error('[DELETE /:id] Error:', error);

      if (
        (error as Error).message.includes('not found') ||
        (error as Error).message.includes('access denied')
      ) {
        res.status(404).json({
          success: false,
          message: 'Document not found or access denied',
        });
        return;
      }

      res.status(500).json({
        success: false,
        message: (error as Error).message || 'Failed to delete document',
      });
    }
  }
);

export default router;
