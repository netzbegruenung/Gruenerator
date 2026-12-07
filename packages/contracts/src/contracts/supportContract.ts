/**
 * ts-rest contract for the person's side of the support threads.
 *
 * Mounted under `/api/support` behind `requireAuth` (routes.ts); every route
 * acts on the signed-in person's own threads only.
 */
import { initContract } from '@ts-rest/core';

import {
  supportAttachmentResponseSchema,
  supportCreateResponseSchema,
  supportErrorSchema,
  supportIdParamsSchema,
  supportSendBodySchema,
  supportSendResponseSchema,
  supportStatusBodySchema,
  supportStatusResponseSchema,
  supportThreadListResponseSchema,
  supportThreadResponseSchema,
  supportUnreadResponseSchema,
} from '../schemas/support.js';

const c = initContract();

const ERRORS = {
  401: supportErrorSchema,
  500: supportErrorSchema,
} as const;

export const supportContract = c.router(
  {
    threads: {
      method: 'GET',
      path: '/api/support/threads',
      responses: { 200: supportThreadListResponseSchema, ...ERRORS },
      summary: 'Eigene Support-Anliegen, offene zuerst',
    },
    create: {
      method: 'POST',
      path: '/api/support/threads',
      body: supportSendBodySchema,
      responses: { 200: supportCreateResponseSchema, 400: supportErrorSchema, ...ERRORS },
      summary: 'Neues Support-Anliegen mit der ersten Nachricht',
    },
    thread: {
      method: 'GET',
      path: '/api/support/threads/:id',
      pathParams: supportIdParamsSchema,
      responses: { 200: supportThreadResponseSchema, 404: supportErrorSchema, ...ERRORS },
      summary: 'Ein eigenes Anliegen lesen (markiert Antworten als gelesen)',
    },
    send: {
      method: 'POST',
      path: '/api/support/threads/:id/messages',
      pathParams: supportIdParamsSchema,
      body: supportSendBodySchema,
      responses: {
        200: supportSendResponseSchema,
        400: supportErrorSchema,
        404: supportErrorSchema,
        ...ERRORS,
      },
      summary: 'Im eigenen Anliegen schreiben (öffnet ein erledigtes wieder)',
    },
    setStatus: {
      method: 'POST',
      path: '/api/support/threads/:id/status',
      pathParams: supportIdParamsSchema,
      body: supportStatusBodySchema,
      responses: { 200: supportStatusResponseSchema, 404: supportErrorSchema, ...ERRORS },
      summary: 'Eigenes Anliegen als erledigt markieren oder wieder öffnen',
    },
    unread: {
      method: 'GET',
      path: '/api/support/unread',
      responses: { 200: supportUnreadResponseSchema, ...ERRORS },
      summary: 'Anzahl ungelesener Support-Antworten',
    },
    attachment: {
      method: 'GET',
      path: '/api/support/attachments/:id',
      pathParams: supportIdParamsSchema,
      responses: { 200: supportAttachmentResponseSchema, 404: supportErrorSchema, ...ERRORS },
      summary: 'Screenshot einer eigenen Support-Nachricht',
    },
  },
  { pathPrefix: '' }
);
