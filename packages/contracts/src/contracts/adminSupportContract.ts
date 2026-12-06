/**
 * ts-rest contract for the admin side of the Support-Chat.
 *
 * Mounted under `/api/auth/admin/support`: `requireAuth` at the prefix
 * (routes.ts), every handler checks `requireInstanceAdmin` itself.
 */
import { initContract } from '@ts-rest/core';

import {
  adminSupportChatListResponseSchema,
  adminSupportChatResponseSchema,
  adminSupportReplyBodySchema,
  adminSupportStatsResponseSchema,
  supportAttachmentResponseSchema,
  supportErrorSchema,
  supportIdParamsSchema,
  supportSendResponseSchema,
} from '../schemas/support.js';

const c = initContract();

const ERRORS = {
  401: supportErrorSchema,
  403: supportErrorSchema,
  500: supportErrorSchema,
} as const;

export const adminSupportContract = c.router(
  {
    list: {
      method: 'GET',
      path: '/api/auth/admin/support/chats',
      responses: { 200: adminSupportChatListResponseSchema, ...ERRORS },
      summary: 'Alle Support-Chats, unbeantwortete zuerst (Admin)',
    },
    chat: {
      method: 'GET',
      path: '/api/auth/admin/support/chats/:id',
      pathParams: supportIdParamsSchema,
      responses: { 200: adminSupportChatResponseSchema, 404: supportErrorSchema, ...ERRORS },
      summary: 'Einen Support-Chat lesen (markiert ihn für alle Admins als gelesen)',
    },
    reply: {
      method: 'POST',
      path: '/api/auth/admin/support/chats/:id/messages',
      pathParams: supportIdParamsSchema,
      body: adminSupportReplyBodySchema,
      responses: {
        200: supportSendResponseSchema,
        400: supportErrorSchema,
        404: supportErrorSchema,
        ...ERRORS,
      },
      summary: 'Im Support-Chat antworten (Admin)',
    },
    stats: {
      method: 'GET',
      path: '/api/auth/admin/support/stats',
      responses: { 200: adminSupportStatsResponseSchema, ...ERRORS },
      summary: 'Anzahl unbeantworteter Support-Chats (Admin)',
    },
    attachment: {
      method: 'GET',
      path: '/api/auth/admin/support/attachments/:id',
      pathParams: supportIdParamsSchema,
      responses: { 200: supportAttachmentResponseSchema, 404: supportErrorSchema, ...ERRORS },
      summary: 'Screenshot einer Support-Nachricht (Admin)',
    },
  },
  { pathPrefix: '' }
);
