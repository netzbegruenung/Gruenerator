/**
 * ts-rest router for the PDF-Editor's JSON endpoints. requireAuth sits at the
 * `/api/pdf-documents` prefix in routes.ts. Reading needs `checkDocumentAccess`
 * (no access answers 404), writing `canWriteDocument` (403).
 */
import { pdfEditorContract } from '@gruenerator/contracts';
import { createExpressEndpoints, initServer } from '@ts-rest/express';

import {
  createPdfComment,
  listPdfComments,
  setPdfCommentResolved,
} from '../../services/pdfEditor/pdfDocumentRepository.js';
import { logContractValidationError } from '../../utils/contractValidationLogger.js';
import { createLogger } from '../../utils/logger.js';

import { requestUserId, resolvePdfAccess } from './pdfEditorAccess.js';

import type { Application } from 'express';

const log = createLogger('pdfEditorContract');
const s = initServer();

const NOT_FOUND = { status: 404 as const, body: { error: 'PDF nicht gefunden.' } };
const READ_ONLY = {
  status: 403 as const,
  body: { error: 'Du hast keine Schreibrechte für dieses PDF.' },
};

export const pdfEditorContractRouter = s.router(pdfEditorContract, {
  get: async ({ req, params }) => {
    const access = await resolvePdfAccess(params.id, requestUserId(req));
    if (access.status === 'not_found') return NOT_FOUND;
    return {
      status: 200 as const,
      body: { title: access.doc.title, sources: access.doc.sources, canWrite: access.canWrite },
    };
  },

  listComments: async ({ req, params }) => {
    const access = await resolvePdfAccess(params.id, requestUserId(req));
    if (access.status === 'not_found') return NOT_FOUND;
    return { status: 200 as const, body: { comments: await listPdfComments(params.id) } };
  },

  createComment: async ({ req, params, body }) => {
    const userId = requestUserId(req);
    const access = await resolvePdfAccess(params.id, userId);
    if (access.status === 'not_found') return NOT_FOUND;
    if (!access.canWrite) return READ_ONLY;
    const comment = await createPdfComment({
      documentId: params.id,
      authorId: userId,
      pageId: body.pageId,
      x: body.x,
      y: body.y,
      body: body.body,
      parentId: body.parentId ?? null,
    });
    return comment ? { status: 201 as const, body: comment } : NOT_FOUND;
  },

  updateComment: async ({ req, params, body }) => {
    const access = await resolvePdfAccess(params.id, requestUserId(req));
    if (access.status === 'not_found') return NOT_FOUND;
    if (!access.canWrite) return READ_ONLY;
    const comment = await setPdfCommentResolved(params.id, params.commentId, body.resolved);
    return comment ? { status: 200 as const, body: comment } : NOT_FOUND;
  },
});

export function mountPdfEditorContractRouter(app: Application): void {
  createExpressEndpoints(pdfEditorContract, pdfEditorContractRouter, app, {
    requestValidationErrorHandler: logContractValidationError(log, 'pdfEditorContract'),
  });
}
