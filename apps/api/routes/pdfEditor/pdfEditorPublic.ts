/**
 * Read-only guest routes for a PDF with a public link. Mounted at
 * `/api/pdf-documents/public` WITHOUT auth, before the authenticated `/api/pdf-documents`
 * mount. Every handler goes through `loadPublicPdf`; anything that is not a public, live pdf
 * is a 404 (private, trashed, other subtype and malformed ids look the same). GET only, no
 * comments — guests get the title and the rendered export, nothing else.
 */
import express, {
  type NextFunction,
  type Request,
  type RequestHandler,
  type Response,
} from 'express';

import { getPublicPdfDocument } from '../../services/pdfEditor/pdfDocumentRepository.js';
import { isUuid } from '../../utils/params.js';

import { sendPublicPdfExport } from './pdfEditorFiles.js';

const NOT_FOUND = { error: 'PDF nicht gefunden.' } as const;

type PublicPdf = NonNullable<Awaited<ReturnType<typeof getPublicPdfDocument>>>;

function publicPdfOf(res: Response): PublicPdf {
  return res.locals.publicPdf as PublicPdf;
}

/** The one guard: a uuid that names a public, non-trashed pdf — else 404. */
const loadPublicPdf: RequestHandler = async (req, res, next) => {
  try {
    const id = String(req.params.id);
    const doc = isUuid(id) ? await getPublicPdfDocument(id) : null;
    if (!doc) {
      res.status(404).json(NOT_FOUND);
      return;
    }
    res.locals.publicPdf = doc;
    next();
  } catch (error) {
    next(error);
  }
};

export const pdfEditorPublicRouter = express.Router();

pdfEditorPublicRouter.get('/:id', loadPublicPdf, (_req: Request, res: Response) => {
  const doc = publicPdfOf(res);
  res.setHeader('Cache-Control', 'private, no-cache');
  res.json({ title: doc.title });
});

// Guests get only the rendered export (redaction burned in, no comments, whatever the query
// says) — never source bytes, stored images or the Yjs state.
pdfEditorPublicRouter.get(
  '/:id/export',
  loadPublicPdf,
  async (_req: Request, res: Response, next: NextFunction) => {
    try {
      await sendPublicPdfExport(res, publicPdfOf(res));
    } catch (error) {
      next(error);
    }
  }
);
