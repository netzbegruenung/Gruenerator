/**
 * ts-rest router for the admin side of Support: every person's threads.
 *
 * `requireAuth` sits at the prefix `/api/auth/admin/support` (routes.ts); every
 * handler checks `requireInstanceAdmin` itself.
 */
import { adminSupportContract } from '@gruenerator/contracts';
import { createExpressEndpoints, initServer } from '@ts-rest/express';

import {
  anyAttachment,
  countUnansweredThreads,
  listThreads,
  readThreadAsAdmin,
  replyAsAdmin,
  setThreadStatusAsAdmin,
  toDataUrl,
} from '../../services/support/supportService.js';
import { requireInstanceAdmin } from '../../utils/adminAuthz.js';
import { logContractValidationError } from '../../utils/contractValidationLogger.js';
import { getAuthedUser } from '../../utils/getAuthedUser.js';
import { createLogger } from '../../utils/logger.js';

import type { Application, Request } from 'express';

const log = createLogger('adminSupportContractRouter');

const FORBIDDEN = {
  status: 403 as const,
  body: { success: false as const, message: 'Keine Admin-Berechtigung.' },
};

const NOT_FOUND = {
  status: 404 as const,
  body: { success: false as const, message: 'Anliegen nicht gefunden.' },
};

const serverError = (message: string) => ({
  status: 500 as const,
  body: { success: false as const, message },
});

const s = initServer();

async function admin(req: Request): Promise<{ id: string; name: string | null } | null> {
  const user = getAuthedUser(req);
  if (!(await requireInstanceAdmin(user.id, user.email))) return null;
  return { id: user.id, name: user.display_name ?? user.username ?? null };
}

export const adminSupportContractRouter = s.router(adminSupportContract, {
  list: async ({ req, query }) => {
    if (!(await admin(req))) return FORBIDDEN;
    try {
      return { status: 200 as const, body: { threads: await listThreads(query.status) } };
    } catch (error) {
      log.error('[adminSupport.list] failed:', error);
      return serverError('Anliegen konnten nicht geladen werden.');
    }
  },

  thread: async ({ req, params }) => {
    const me = await admin(req);
    if (!me) return FORBIDDEN;
    try {
      const thread = await readThreadAsAdmin(me.id, params.id);
      return thread ? { status: 200 as const, body: thread } : NOT_FOUND;
    } catch (error) {
      log.error('[adminSupport.thread] failed:', error);
      return serverError('Das Anliegen konnte nicht geladen werden.');
    }
  },

  reply: async ({ req, params, body }) => {
    const me = await admin(req);
    if (!me) return FORBIDDEN;
    try {
      const message = await replyAsAdmin(me, params.id, body.message);
      if (!message) return NOT_FOUND;
      log.info('[adminSupport.reply]', { adminId: me.id, threadId: params.id });
      return { status: 200 as const, body: { message } };
    } catch (error) {
      log.error('[adminSupport.reply] failed:', error);
      return serverError('Die Antwort konnte nicht gesendet werden.');
    }
  },

  setStatus: async ({ req, params, body }) => {
    const me = await admin(req);
    if (!me) return FORBIDDEN;
    try {
      const thread = await setThreadStatusAsAdmin(params.id, body.status);
      if (!thread) return NOT_FOUND;
      log.info('[adminSupport.setStatus]', {
        adminId: me.id,
        threadId: params.id,
        status: body.status,
      });
      return { status: 200 as const, body: { thread } };
    } catch (error) {
      log.error('[adminSupport.setStatus] failed:', error);
      return serverError('Der Status konnte nicht geändert werden.');
    }
  },

  stats: async ({ req }) => {
    if (!(await admin(req))) return FORBIDDEN;
    try {
      return { status: 200 as const, body: { unanswered: await countUnansweredThreads() } };
    } catch (error) {
      log.error('[adminSupport.stats] failed:', error);
      return serverError('Anliegen konnten nicht gezählt werden.');
    }
  },

  attachment: async ({ req, params }) => {
    if (!(await admin(req))) return FORBIDDEN;
    try {
      const att = await anyAttachment(params.id);
      if (!att) {
        return {
          status: 404 as const,
          body: { success: false as const, message: 'Anhang nicht gefunden.' },
        };
      }
      return { status: 200 as const, body: { dataUrl: toDataUrl(att) } };
    } catch (error) {
      log.error('[adminSupport.attachment] failed:', error);
      return serverError('Der Anhang konnte nicht geladen werden.');
    }
  },
});

export function mountAdminSupportContractRouter(app: Application): void {
  createExpressEndpoints(adminSupportContract, adminSupportContractRouter, app, {
    requestValidationErrorHandler: logContractValidationError(log, 'adminSupportContractRouter'),
  });
}
