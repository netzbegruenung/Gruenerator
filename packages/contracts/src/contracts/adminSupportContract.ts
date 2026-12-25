/**
 * ts-rest contract for the admin side of the support threads.
 *
 * Mounted under `/api/auth/admin/support`: `requireAuth` at the prefix
 * (routes.ts), every handler checks `requireInstanceAdmin` itself.
 */
import { initContract } from '@ts-rest/core';

import {
  adminSupportListQuerySchema,
  adminSupportReplyBodySchema,
  adminSupportStatsResponseSchema,
  adminSupportStatusResponseSchema,
  adminSupportThreadListResponseSchema,
  adminSupportThreadResponseSchema,
  supportAttachmentResponseSchema,
  supportErrorSchema,
  supportIdParamsSchema,
  supportSendResponseSchema,
  supportGithubIssueSchema,
  supportIssueCreateBodySchema,
  supportIssueDraftSchema,
  supportStatusBodySchema,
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
      path: '/api/auth/admin/support/threads',
      query: adminSupportListQuerySchema,
      responses: { 200: adminSupportThreadListResponseSchema, ...ERRORS },
      summary: 'Support-Anliegen nach Status, unbeantwortete zuerst (Admin)',
    },
    thread: {
      method: 'GET',
      path: '/api/auth/admin/support/threads/:id',
      pathParams: supportIdParamsSchema,
      responses: { 200: adminSupportThreadResponseSchema, 404: supportErrorSchema, ...ERRORS },
      summary: 'Ein Anliegen lesen (markiert es für alle Admins als gelesen)',
    },
    reply: {
      method: 'POST',
      path: '/api/auth/admin/support/threads/:id/messages',
      pathParams: supportIdParamsSchema,
      body: adminSupportReplyBodySchema,
      responses: {
        200: supportSendResponseSchema,
        400: supportErrorSchema,
        404: supportErrorSchema,
        ...ERRORS,
      },
      summary: 'Im Anliegen antworten (Admin)',
    },
    setStatus: {
      method: 'POST',
      path: '/api/auth/admin/support/threads/:id/status',
      pathParams: supportIdParamsSchema,
      body: supportStatusBodySchema,
      responses: { 200: adminSupportStatusResponseSchema, 404: supportErrorSchema, ...ERRORS },
      summary: 'Anliegen als erledigt markieren oder wieder öffnen (Admin)',
    },
    issueDraft: {
      method: 'POST',
      path: '/api/auth/admin/support/threads/:id/issue-draft',
      pathParams: supportIdParamsSchema,
      body: c.noBody(),
      responses: {
        200: supportIssueDraftSchema,
        404: supportErrorSchema,
        502: supportErrorSchema,
        503: supportErrorSchema,
        ...ERRORS,
      },
      summary: 'Anonymisierten GitHub-Issue-Entwurf aus einem Anliegen erstellen (Admin)',
    },
    createIssue: {
      method: 'POST',
      path: '/api/auth/admin/support/threads/:id/issue',
      pathParams: supportIdParamsSchema,
      body: supportIssueCreateBodySchema,
      responses: {
        200: supportGithubIssueSchema,
        400: supportErrorSchema,
        404: supportErrorSchema,
        409: supportErrorSchema,
        502: supportErrorSchema,
        503: supportErrorSchema,
        ...ERRORS,
      },
      summary: 'GitHub-Issue aus einem geprüften Entwurf anlegen (Admin)',
    },
    stats: {
      method: 'GET',
      path: '/api/auth/admin/support/stats',
      responses: { 200: adminSupportStatsResponseSchema, ...ERRORS },
      summary: 'Anzahl unbeantworteter offener Anliegen (Admin)',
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
