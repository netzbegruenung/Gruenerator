/**
 * ts-rest contract for the "Deine Daten" group of the Datenschutz settings
 * (`/api/privacy`). All routes act on the authenticated person; requireAuth
 * and the limiters sit on the prefix in routes.ts.
 *
 * Ending a share is deliberately NOT here: each kind's own share route
 * already checks ownership and clears project shares, so the client calls
 * those (see `revokeSharedContent` in @gruenerator/shared).
 */
import { initContract } from '@ts-rest/core';
import { z } from 'zod';

import { binaryFileResponseSchema } from '../schemas/exports.js';
import {
  chatAttachmentListResponseSchema,
  privacyErrorResponseSchema,
  privacyOkResponseSchema,
  sharedContentListResponseSchema,
} from '../schemas/privacy.js';

const c = initContract();

export const privacyContract = c.router(
  {
    /** GET /api/privacy/shares — everything the person currently shares by link or publicly. */
    listShares: {
      method: 'GET',
      path: '/api/privacy/shares',
      responses: {
        200: sharedContentListResponseSchema,
        401: privacyErrorResponseSchema,
        500: privacyErrorResponseSchema,
      },
      summary: 'List active shares across content kinds',
    },
    /** GET /api/privacy/attachments — files the person attached in chats. */
    listAttachments: {
      method: 'GET',
      path: '/api/privacy/attachments',
      responses: {
        200: chatAttachmentListResponseSchema,
        401: privacyErrorResponseSchema,
        500: privacyErrorResponseSchema,
      },
      summary: 'List chat attachments',
    },
    /** DELETE /api/privacy/attachments/:id — the file, its extracted text and its search chunks. */
    deleteAttachment: {
      method: 'DELETE',
      path: '/api/privacy/attachments/:id',
      pathParams: z.object({ id: z.string().uuid() }),
      body: c.noBody(),
      responses: {
        200: privacyOkResponseSchema,
        401: privacyErrorResponseSchema,
        404: privacyErrorResponseSchema,
        500: privacyErrorResponseSchema,
      },
      summary: 'Delete one chat attachment',
    },
    /**
     * POST /api/privacy/export — ZIP of the person's own data as JSON and
     * Markdown. POST so no link or prefetch can trigger it.
     * Axios usage: { responseType: 'blob' }
     */
    exportData: {
      method: 'POST',
      path: '/api/privacy/export',
      body: c.noBody(),
      responses: {
        200: binaryFileResponseSchema,
        401: privacyErrorResponseSchema,
        413: privacyErrorResponseSchema,
        500: privacyErrorResponseSchema,
      },
      summary: 'Export own data as ZIP',
    },
  },
  { pathPrefix: '' }
);

export type PrivacyContract = typeof privacyContract;
