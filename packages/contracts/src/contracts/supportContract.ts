/**
 * ts-rest contract for the person's side of the Support-Chat.
 *
 * Mounted under `/api/support` behind `requireAuth` (routes.ts); every route
 * acts on the signed-in person's own chat only.
 */
import { initContract } from '@ts-rest/core';

import {
  supportAttachmentResponseSchema,
  supportErrorSchema,
  supportIdParamsSchema,
  supportMessagesResponseSchema,
  supportSendBodySchema,
  supportSendResponseSchema,
  supportUnreadResponseSchema,
} from '../schemas/support.js';

const c = initContract();

const ERRORS = {
  401: supportErrorSchema,
  500: supportErrorSchema,
} as const;

export const supportContract = c.router(
  {
    messages: {
      method: 'GET',
      path: '/api/support/messages',
      responses: { 200: supportMessagesResponseSchema, ...ERRORS },
      summary: 'Eigenen Support-Chat lesen (markiert Antworten als gelesen)',
    },
    send: {
      method: 'POST',
      path: '/api/support/messages',
      body: supportSendBodySchema,
      responses: { 200: supportSendResponseSchema, 400: supportErrorSchema, ...ERRORS },
      summary: 'Nachricht an den Support schreiben',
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
