import { Router, type Response } from 'express';
import multer from 'multer';
import { z } from 'zod';

import { getPostgresInstance } from '../../database/services/PostgresService/PostgresService.js';
import { requireAuth } from '../../middleware/authMiddleware.js';
import { validateBody, type TypedRequest } from '../../middleware/validateBody.js';
import NextcloudApiClient from '../../services/api-clients/nextcloudApiClient.js';
import { seedYjsStateSafe } from '../../services/docs/seedYjsState.js';
import { markdownToHtml } from '../../services/markdown/index.js';
import { ocrService } from '../../services/OcrService/index.js';
import { getWolkeSyncService } from '../../services/sync/index.js';
import { extractTitleFromHtml } from '../../services/tiptap/contentConverter.js';
import { toUserFacingMessage } from '../../utils/errors/index.js';
import { productText } from '../../utils/productText.js';
import { CloudPathError } from '../../utils/validation/cloudPaths.js';

import { textBufferToHtml, textImportKind, type TextImportKind } from './textImport.js';

const router = Router();
const db = getPostgresInstance();

const MAX_IMPORT_SIZE = 5 * 1024 * 1024;

const upload = multer({
  defParamCharset: 'utf8',
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024 },
});

const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/msword',
  'application/vnd.oasis.opendocument.text',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
]);

const MIME_BY_EXTENSION: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.doc': 'application/msword',
  '.odt': 'application/vnd.oasis.opendocument.text',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
};

function titleFromFilename(filename: string): string {
  return (
    filename
      .replace(/\.[^.]+$/, '')
      .replace(/[_-]+/g, ' ')
      .trim() || 'Importiertes Dokument'
  );
}

const UNSUPPORTED_FORMAT_MESSAGE =
  'Nicht unterstütztes Dateiformat. Erlaubt: PDF, DOCX, DOC, ODT, PPTX, TXT, MD';

/** Text files carry their content as-is — no OCR, no cost, no page budget. */
async function textBufferToDocument(
  buffer: Buffer,
  filename: string,
  kind: TextImportKind,
  userId: string,
  source: string
): Promise<{ documentId: string; url: string }> {
  const html = textBufferToHtml(buffer, kind);
  if (!html) {
    throw new OcrImportError('Die Datei ist leer.', 422);
  }
  return htmlToDocument(html, filename, userId, source, kind === 'markdown');
}

async function ocrBufferToDocument(
  buffer: Buffer,
  filename: string,
  mimeType: string,
  userId: string,
  source: string
): Promise<{ documentId: string; url: string }> {
  const base64Data = buffer.toString('base64');
  let extractionResult: Awaited<ReturnType<typeof ocrService.extractTextFromBase64>>;
  try {
    extractionResult = await ocrService.extractTextFromBase64(base64Data, filename, mimeType);
  } catch (error) {
    // PDF.js läuft lokal als letzte Stufe für PDFs. Wirft es InvalidPDFException,
    // ist die Datei selbst kaputt, kein Anbieter ausgefallen — „versuche es
    // erneut" (der 500er unten) hilft dann nicht.
    if (error instanceof Error && error.name === 'InvalidPDFException') {
      throw new OcrImportError(
        'Die PDF-Datei ist beschädigt oder keine gültige PDF. Bitte exportiere sie neu.',
        422
      );
    }
    throw error;
  }

  if (!extractionResult.text?.trim()) {
    throw new OcrImportError(
      'Kein Text erkannt. Die Datei ist möglicherweise leer oder nicht lesbar.',
      422
    );
  }

  console.log(
    `[DocsImport] OCR complete (${source}): ${extractionResult.text.length} chars, method=${extractionResult.method}`
  );

  const html = markdownToHtml(extractionResult.text);

  if (!html?.trim()) {
    throw new OcrImportError('Konvertierung fehlgeschlagen', 422);
  }

  return htmlToDocument(html, filename, userId, source, true);
}

async function htmlToDocument(
  html: string,
  filename: string,
  userId: string,
  source: string,
  titleFromContent: boolean
): Promise<{ documentId: string; url: string }> {
  const htmlSizeBytes = new Blob([html]).size;
  if (htmlSizeBytes > MAX_IMPORT_SIZE) {
    throw new OcrImportError(
      `Dokument zu groß: ${(htmlSizeBytes / 1024 / 1024).toFixed(1)}MB (max ${MAX_IMPORT_SIZE / 1024 / 1024}MB)`,
      413
    );
  }

  const contentTitle = titleFromContent ? extractTitleFromHtml(html) : 'Untitled Document';
  const title = contentTitle !== 'Untitled Document' ? contentTitle : titleFromFilename(filename);

  const result = await db.query(
    `INSERT INTO collaborative_documents
      (title, content, created_by, last_edited_by, document_subtype, is_public, permissions)
     VALUES ($1, $2, $3, $3, 'blank', false, $4)
     RETURNING *`,
    [
      title,
      html,
      userId,
      JSON.stringify({
        [userId]: {
          level: 'owner',
          granted_at: new Date().toISOString(),
        },
      }),
    ]
  );

  const document = result[0];

  await seedYjsStateSafe(document.id as string, html, 'DocsImport');

  console.log(`[DocsImport] Created document ${document.id} from ${filename} (${source})`);

  return { documentId: document.id as string, url: `/office/${document.id}` };
}

class OcrImportError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

/**
 * @route   POST /api/docs/from-import
 * @desc    Import a PDF/DOCX/ODT/PPTX file (via OCR) or a TXT/MD file (verbatim) as a collaborative document
 * @access  Private (requires authentication)
 */
router.post(
  '/from-import',
  requireAuth,
  upload.single('file'),
  async (req: TypedRequest<Record<string, never>>, res: Response) => {
    try {
      const userId = req.user?.id;
      if (!userId) {
        return res.status(401).json({ error: 'User not authenticated' });
      }

      const file = req.file;
      if (!file) {
        return res.status(400).json({ error: 'No file provided' });
      }

      const textKind = textImportKind(file.originalname);
      if (!textKind && !ALLOWED_MIME_TYPES.has(file.mimetype)) {
        return res.status(400).json({ error: UNSUPPORTED_FORMAT_MESSAGE });
      }

      console.log(
        '[DocsImport] User %s importing file: %s (%s, %dKB)',
        userId,
        file.originalname,
        file.mimetype,
        Number((file.size / 1024).toFixed(0))
      );

      const result = textKind
        ? await textBufferToDocument(
            file.buffer,
            file.originalname,
            textKind,
            userId,
            'file-upload'
          )
        : await ocrBufferToDocument(
            file.buffer,
            file.originalname,
            file.mimetype,
            userId,
            'file-upload'
          );

      return res.status(201).json({ ...result, success: true });
    } catch (error: unknown) {
      console.error('[DocsImport] Error importing file:', error);

      if (error instanceof OcrImportError) {
        return res.status(error.status).json({ error: toUserFacingMessage(error) });
      }

      return res.status(500).json({
        error: 'Import fehlgeschlagen. Bitte versuche es erneut.',
      });
    }
  }
);

const wolkeImportSchema = z.object({
  shareLinkId: z.string().min(1),
  filePath: z.string().min(1),
  fileName: z.string().min(1),
});

/**
 * @route   POST /api/docs/from-wolke
 * @desc    Import a file from Nextcloud/Wolke as a styled collaborative document via OCR
 * @access  Private (requires authentication)
 */
router.post(
  '/from-wolke',
  requireAuth,
  validateBody(wolkeImportSchema),
  async (req: TypedRequest<z.infer<typeof wolkeImportSchema>>, res: Response) => {
    try {
      const userId = req.user?.id;
      if (!userId) {
        return res.status(401).json({ error: 'User not authenticated' });
      }

      const { shareLinkId, filePath, fileName } = req.body;

      const ext = '.' + fileName.split('.').pop()?.toLowerCase() || '';
      const textKind = textImportKind(fileName);
      const mimeType = MIME_BY_EXTENSION[ext];
      if (!textKind && !mimeType) {
        return res.status(400).json({ error: UNSUPPORTED_FORMAT_MESSAGE });
      }

      console.log(
        '[DocsImport:Wolke] User %s importing from Wolke: %s (share=%s)',
        userId,
        fileName,
        shareLinkId
      );

      const wolkeSyncService = getWolkeSyncService();
      const shareLink = await wolkeSyncService.getShareLink(userId, shareLinkId);

      if (!shareLink?.share_link) {
        return res.status(404).json({ error: productText('Wolke-Verbindung nicht gefunden') });
      }

      const client = await NextcloudApiClient.create({
        shareLink: shareLink.share_link,
        password: shareLink.password,
      });
      const downloaded = await client.downloadFile(filePath);

      if (!downloaded.buffer || downloaded.buffer.length === 0) {
        return res
          .status(422)
          .json({ error: productText('Datei konnte nicht von der Wolke heruntergeladen werden') });
      }

      console.log(
        '[DocsImport:Wolke] Downloaded %s: %dKB',
        fileName,
        Number((downloaded.size / 1024).toFixed(0))
      );

      const result = textKind
        ? await textBufferToDocument(downloaded.buffer, fileName, textKind, userId, 'wolke')
        : await ocrBufferToDocument(downloaded.buffer, fileName, mimeType, userId, 'wolke');

      return res.status(201).json({ ...result, success: true });
    } catch (error: unknown) {
      console.error('[DocsImport:Wolke] Error:', error);

      if (error instanceof OcrImportError) {
        return res.status(error.status).json({ error: toUserFacingMessage(error) });
      }

      // Ein `filePath`, der die Freigabe verlässt, ist eine schlechte Anfrage
      // und keine Panne auf unserer Seite (#3043). Der abgewiesene Pfad steht
      // im Log, nicht in der Antwort: er käme zwar von der aufrufenden Seite
      // selbst zurück, aber `no-raw-error-to-client` unterscheidet das nicht —
      // und soll es nicht, sonst wird die Regel zur Ermessensfrage.
      if (error instanceof CloudPathError) {
        return res
          .status(400)
          .json({ error: productText('Ungültiger Dateipfad in der Wolke-Freigabe.') });
      }

      return res.status(500).json({
        error: productText('Import aus Wolke fehlgeschlagen. Bitte versuche es erneut.'),
      });
    }
  }
);

export default router;
