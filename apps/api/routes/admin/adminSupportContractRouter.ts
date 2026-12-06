/**
 * ts-rest router for the admin side of the Support-Chat.
 *
 * `requireAuth` sits at the prefix `/api/auth/admin/support` (routes.ts); every
 * handler checks `requireInstanceAdmin` itself.
 */
import { adminSupportContract } from '@gruenerator/contracts';
import { createExpressEndpoints, initServer } from '@ts-rest/express';

import {
  anyAttachment,
  countUnansweredChats,
  listChats,
  readChatAsAdmin,
  replyAsAdmin,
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
  body: { success: false as const, message: 'Support-Chat nicht gefunden.' },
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
  list: async ({ req }) => {
    if (!(await admin(req))) return FORBIDDEN;
    try {
      return { status: 200 as const, body: { chats: await listChats() } };
    } catch (error) {
      log.error('[adminSupport.list] failed:', error);
      return serverError('Support-Chats konnten nicht geladen werden.');
    }
  },

  chat: async ({ req, params }) => {
    const me = await admin(req);
    if (!me) return FORBIDDEN;
    try {
      const chat = await readChatAsAdmin(me.id, params.id);
      return chat ? { status: 200 as const, body: chat } : NOT_FOUND;
    } catch (error) {
      log.error('[adminSupport.chat] failed:', error);
      return serverError('Der Support-Chat konnte nicht geladen werden.');
    }
  },

  reply: async ({ req, params, body }) => {
    const me = await admin(req);
    if (!me) return FORBIDDEN;
    try {
      const message = await replyAsAdmin(me, params.id, body.message);
      if (!message) return NOT_FOUND;
      log.info('[adminSupport.reply]', { adminId: me.id, chatId: params.id });
      return { status: 200 as const, body: { message } };
    } catch (error) {
      log.error('[adminSupport.reply] failed:', error);
      return serverError('Die Antwort konnte nicht gesendet werden.');
    }
  },

  stats: async ({ req }) => {
    if (!(await admin(req))) return FORBIDDEN;
    try {
      return { status: 200 as const, body: { unanswered: await countUnansweredChats() } };
    } catch (error) {
      log.error('[adminSupport.stats] failed:', error);
      return serverError('Support-Chats konnten nicht gezählt werden.');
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
