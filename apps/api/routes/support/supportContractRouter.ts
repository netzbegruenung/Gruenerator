/**
 * ts-rest router for the person's side of the Support-Chat. `requireAuth`
 * and a write limiter sit at the prefix `/api/support` (routes.ts); every
 * handler acts on the signed-in person's own chat only.
 */
import { supportContract } from '@gruenerator/contracts';
import { createExpressEndpoints, initServer } from '@ts-rest/express';

import {
  countUnreadReplies,
  ownAttachment,
  readOwnChat,
  sendUserMessage,
  toDataUrl,
} from '../../services/support/supportService.js';
import { logContractValidationError } from '../../utils/contractValidationLogger.js';
import { getAuthedUser } from '../../utils/getAuthedUser.js';
import { createLogger } from '../../utils/logger.js';

import type { Application } from 'express';

const log = createLogger('supportContractRouter');

const serverError = (message: string) => ({
  status: 500 as const,
  body: { success: false as const, message },
});

const s = initServer();

export const supportContractRouter = s.router(supportContract, {
  messages: async ({ req }) => {
    try {
      const user = getAuthedUser(req);
      return { status: 200 as const, body: { messages: await readOwnChat(user.id) } };
    } catch (error) {
      log.error('[support.messages] failed:', error);
      return serverError('Der Support-Chat konnte nicht geladen werden.');
    }
  },

  send: async ({ req, body }) => {
    try {
      const user = getAuthedUser(req);
      const name = user.display_name ?? user.username ?? user.email ?? null;
      const message = await sendUserMessage({ id: user.id, name }, body);
      return { status: 200 as const, body: { message } };
    } catch (error) {
      log.error('[support.send] failed:', error);
      return serverError('Die Nachricht konnte nicht gesendet werden.');
    }
  },

  unread: async ({ req }) => {
    try {
      const user = getAuthedUser(req);
      return { status: 200 as const, body: { unread: await countUnreadReplies(user.id) } };
    } catch (error) {
      log.error('[support.unread] failed:', error);
      return serverError('Ungelesene Antworten konnten nicht gezählt werden.');
    }
  },

  attachment: async ({ req, params }) => {
    try {
      const user = getAuthedUser(req);
      const att = await ownAttachment(user.id, params.id);
      if (!att) {
        return {
          status: 404 as const,
          body: { success: false as const, message: 'Anhang nicht gefunden.' },
        };
      }
      return { status: 200 as const, body: { dataUrl: toDataUrl(att) } };
    } catch (error) {
      log.error('[support.attachment] failed:', error);
      return serverError('Der Anhang konnte nicht geladen werden.');
    }
  },
});

export function mountSupportContractRouter(app: Application): void {
  createExpressEndpoints(supportContract, supportContractRouter, app, {
    requestValidationErrorHandler: logContractValidationError(log, 'supportContractRouter'),
  });
}
