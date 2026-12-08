/**
 * ts-rest router for the person's side of Support: their own threads, one per
 * problem. `requireAuth` and a write limiter sit at the prefix `/api/support`
 * (routes.ts); every handler acts on the signed-in person's own threads only.
 */
import { supportContract } from '@gruenerator/contracts';
import { createExpressEndpoints, initServer } from '@ts-rest/express';

import {
  countUnreadReplies,
  createThread,
  InvalidScreenshotError,
  listOwnThreads,
  ownAttachment,
  readOwnThread,
  sendUserMessage,
  setOwnThreadStatus,
  toDataUrl,
} from '../../services/support/supportService.js';
import { logContractValidationError } from '../../utils/contractValidationLogger.js';
import { getAuthedUser } from '../../utils/getAuthedUser.js';
import { createLogger } from '../../utils/logger.js';

import type { Application, Request } from 'express';

const log = createLogger('supportContractRouter');

const NOT_FOUND = {
  status: 404 as const,
  body: { success: false as const, message: 'Anliegen nicht gefunden.' },
};

const INVALID_SCREENSHOT = {
  status: 400 as const,
  body: {
    success: false as const,
    message:
      'Der Screenshot konnte nicht mitgesendet werden. Entferne ihn und sende die Nachricht noch einmal.',
  },
};

const serverError = (message: string) => ({
  status: 500 as const,
  body: { success: false as const, message },
});

function sender(req: Request): { id: string; name: string | null } {
  const user = getAuthedUser(req);
  return { id: user.id, name: user.display_name ?? user.username ?? user.email ?? null };
}

const s = initServer();

export const supportContractRouter = s.router(supportContract, {
  threads: async ({ req }) => {
    try {
      const user = getAuthedUser(req);
      return { status: 200 as const, body: { threads: await listOwnThreads(user.id) } };
    } catch (error) {
      log.error('[support.threads] failed:', error);
      return serverError('Deine Anliegen konnten nicht geladen werden.');
    }
  },

  create: async ({ req, body }) => {
    try {
      const created = await createThread(sender(req), body);
      return { status: 200 as const, body: created };
    } catch (error) {
      if (error instanceof InvalidScreenshotError) return INVALID_SCREENSHOT;
      log.error('[support.create] failed:', error);
      return serverError('Die Nachricht konnte nicht gesendet werden.');
    }
  },

  thread: async ({ req, params }) => {
    try {
      const user = getAuthedUser(req);
      const thread = await readOwnThread(user.id, params.id);
      return thread ? { status: 200 as const, body: thread } : NOT_FOUND;
    } catch (error) {
      log.error('[support.thread] failed:', error);
      return serverError('Das Anliegen konnte nicht geladen werden.');
    }
  },

  send: async ({ req, params, body }) => {
    try {
      const message = await sendUserMessage(sender(req), params.id, body);
      return message ? { status: 200 as const, body: { message } } : NOT_FOUND;
    } catch (error) {
      if (error instanceof InvalidScreenshotError) return INVALID_SCREENSHOT;
      log.error('[support.send] failed:', error);
      return serverError('Die Nachricht konnte nicht gesendet werden.');
    }
  },

  setStatus: async ({ req, params, body }) => {
    try {
      const user = getAuthedUser(req);
      const thread = await setOwnThreadStatus(user.id, params.id, body.status);
      return thread ? { status: 200 as const, body: { thread } } : NOT_FOUND;
    } catch (error) {
      log.error('[support.setStatus] failed:', error);
      return serverError('Der Status konnte nicht geändert werden.');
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
