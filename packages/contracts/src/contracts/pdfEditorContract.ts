/**
 * ts-rest contract for the PDF-Editor's JSON endpoints. Upload, file streams
 * and export are plain Express (multipart/binary) in
 * apps/api/routes/pdfEditor/pdfEditorFiles.ts.
 */
import { initContract } from '@ts-rest/core';
import { z } from 'zod';

import {
  createPdfCommentBodySchema,
  pdfCommentSchema,
  pdfDocumentDtoSchema,
  pdfEditorErrorSchema,
  updatePdfCommentBodySchema,
} from '../schemas/pdfEditor.js';

const c = initContract();

const idParams = z.object({ id: z.string().uuid() });

export const pdfEditorContract = c.router(
  {
    get: {
      method: 'GET',
      path: '/api/pdf-documents/:id',
      pathParams: idParams,
      responses: { 200: pdfDocumentDtoSchema, 404: pdfEditorErrorSchema },
      summary: 'Title, sources and write right of a pdf document',
    },
    listComments: {
      method: 'GET',
      path: '/api/pdf-documents/:id/comments',
      pathParams: idParams,
      responses: {
        200: z.object({ comments: z.array(pdfCommentSchema) }),
        404: pdfEditorErrorSchema,
      },
      summary: 'Comments of a pdf document',
    },
    createComment: {
      method: 'POST',
      path: '/api/pdf-documents/:id/comments',
      pathParams: idParams,
      body: createPdfCommentBodySchema,
      responses: { 201: pdfCommentSchema, 403: pdfEditorErrorSchema, 404: pdfEditorErrorSchema },
      summary: 'Add a comment pin or a reply',
    },
    updateComment: {
      method: 'PATCH',
      path: '/api/pdf-documents/:id/comments/:commentId',
      pathParams: z.object({ id: z.string().uuid(), commentId: z.string().uuid() }),
      body: updatePdfCommentBodySchema,
      responses: { 200: pdfCommentSchema, 403: pdfEditorErrorSchema, 404: pdfEditorErrorSchema },
      summary: 'Resolve or reopen a comment',
    },
  },
  { pathPrefix: '' }
);
