/**
 * Read-only guest routes for a PDF with a public link. Mounted at
 * `/api/pdf-documents/public` WITHOUT auth, before the authenticated `/api/pdf-documents`
 * mount. Every handler goes through `loadPublicPdf`; anything that is not a public, live pdf
 * is a 404 (private, trashed, other subtype and malformed ids look the same). GET only, no
 * comments — guests see and download the document, nothing else.
 */
import express, {
  type NextFunction,
  type Request,
  type RequestHandler,
  type Response,
} from 'express';

import { getPublicPdfDocument } from '../../services/pdfEditor/pdfDocumentRepository.js';
import { isUuid } from '../../utils/params.js';

import { sendImage, sendPdfExport, sendSource } from './pdfEditorFiles.js';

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
  res.json({ title: doc.title, sources: doc.sources, canWrite: false });
});

pdfEditorPublicRouter.get(
  '/:id/sources/:sourceId',
  loadPublicPdf,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      await sendSource(res, publicPdfOf(res), String(req.params.sourceId));
    } catch (error) {
      next(error);
    }
  }
);

pdfEditorPublicRouter.get(
  '/:id/images/:imageId',
  loadPublicPdf,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      await sendImage(res, publicPdfOf(res), String(req.params.imageId));
    } catch (error) {
      next(error);
    }
  }
);

// Never with comments, whatever the query string says.
pdfEditorPublicRouter.get(
  '/:id/export',
  loadPublicPdf,
  async (_req: Request, res: Response, next: NextFunction) => {
    try {
      await sendPdfExport(res, publicPdfOf(res), false);
    } catch (error) {
      next(error);
    }
  }
);
