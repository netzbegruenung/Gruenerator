/**
 * ts-rest contract router for the Mail-Eingang (`/api/mail-inbox`).
 *
 * `requireAuth`, the config check, the admin-only and early access gates and the
 * limiters sit on the prefix in routes.ts. No error text reaches a response, and
 * this router logs only an error's name and code. A mail's URL carries only its
 * slug suffix; confirm tokens in URLs are removed from request logs by
 * `utils/redactLinkTokens`.
 */
import { mailInboxContract } from '@gruenerator/contracts';
import { createExpressEndpoints, initServer } from '@ts-rest/express';

import { ensureAddress, replaceAddress } from '../../services/mailInbox/addresses.js';
import { mailInboxConfig } from '../../services/mailInbox/config.js';
import { getMessage, listMessages, trashMessage } from '../../services/mailInbox/messages.js';
import {
  addSender,
  confirmSender,
  listSenders,
  removeSender,
} from '../../services/mailInbox/senders.js';
import { logContractValidationError } from '../../utils/contractValidationLogger.js';
import { getAuthedUser } from '../../utils/getAuthedUser.js';
import { createLogger } from '../../utils/logger.js';

import type { Application, RequestHandler } from 'express';

const log = createLogger('mailInboxContract');

/** 404 while the server has no mailbox: the feature does not exist then. */
export const requireMailInboxConfigured: RequestHandler = (_req, res, next) => {
  if (mailInboxConfig()) {
    next();
    return;
  }
  res.status(404).json({ error: 'Nicht gefunden.' });
};

/** Name and code only: a database or mail error may quote an address. */
function failed(route: string, error: unknown, message: string) {
  log.error(`[mailInboxContract.${route}] failed`, {
    errorName: error instanceof Error ? error.name : typeof error,
    errorCode: (error as { code?: unknown } | null)?.code ?? null,
  });
  return { status: 500 as const, body: { error: message } };
}

const NO_MAIL = { status: 404 as const, body: { error: 'Diese Mail gibt es nicht.' } };

const s = initServer();

export const mailInboxContractRouter = s.router(mailInboxContract, {
  overview: async (args) => {
    try {
      const userId = getAuthedUser(args.req).id;
      const address = await ensureAddress(userId);
      return { status: 200 as const, body: { address, senders: await listSenders(userId) } };
    } catch (error) {
      return failed('overview', error, 'Der Mail-Eingang konnte nicht geladen werden.');
    }
  },

  replaceAddress: async (args) => {
    try {
      const address = await replaceAddress(getAuthedUser(args.req).id);
      return { status: 200 as const, body: { address } };
    } catch (error) {
      return failed('replaceAddress', error, 'Die Adresse konnte nicht erneuert werden.');
    }
  },

  addSender: async (args) => {
    try {
      const result = await addSender(getAuthedUser(args.req).id, args.body.email);
      if (result.ok) return { status: 200 as const, body: result.sender };
      if (result.code === 'RATE_LIMITED') {
        return {
          status: 429 as const,
          body: { error: 'Zu viele Bestätigungsmails. Bitte versuche es in einer Stunde erneut.' },
        };
      }
      return { status: 409 as const, body: { code: result.code } };
    } catch (error) {
      return failed('addSender', error, 'Der Absender konnte nicht hinzugefügt werden.');
    }
  },

  removeSender: async (args) => {
    try {
      const removed = await removeSender(getAuthedUser(args.req).id, args.params.id);
      return removed
        ? { status: 204 as const, body: undefined }
        : { status: 404 as const, body: { error: 'Diesen Absender gibt es nicht.' } };
    } catch (error) {
      return failed('removeSender', error, 'Der Absender konnte nicht entfernt werden.');
    }
  },

  confirmSender: async (args) => {
    try {
      const sender = await confirmSender(getAuthedUser(args.req).id, args.body.token);
      return sender
        ? { status: 200 as const, body: sender }
        : {
            status: 410 as const,
            body: { error: 'Der Link ist abgelaufen oder schon verwendet.' },
          };
    } catch (error) {
      return failed('confirmSender', error, 'Der Absender konnte nicht bestätigt werden.');
    }
  },

  messages: async (args) => {
    try {
      const page = await listMessages(getAuthedUser(args.req).id, args.query.before ?? null);
      return { status: 200 as const, body: page };
    } catch (error) {
      return failed('messages', error, 'Die Mails konnten nicht geladen werden.');
    }
  },

  message: async (args) => {
    try {
      const message = await getMessage(getAuthedUser(args.req).id, args.params.ref);
      return message ? { status: 200 as const, body: message } : NO_MAIL;
    } catch (error) {
      return failed('message', error, 'Die Mail konnte nicht geladen werden.');
    }
  },

  trashMessage: async (args) => {
    try {
      const trashed = await trashMessage(getAuthedUser(args.req).id, args.params.id);
      return trashed ? { status: 204 as const, body: undefined } : NO_MAIL;
    } catch (error) {
      return failed('trashMessage', error, 'Die Mail konnte nicht gelöscht werden.');
    }
  },
});

export function mountMailInboxContractRouter(app: Application): void {
  createExpressEndpoints(mailInboxContract, mailInboxContractRouter, app, {
    requestValidationErrorHandler: logContractValidationError(log, 'mailInboxContract'),
  });
}
