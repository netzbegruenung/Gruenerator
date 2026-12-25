/**
 * ts-rest router for the Chatbots of a person (`chatbotsContract`). The services decide rights
 * (`accessChatbot`): a standalone Chatbot belongs to its creator, the Chatbot of a Website to the
 * Website's admins. Chatbots are gated (`mayUseChatbots`): without it every route answers 404 and
 * the web leaves its section out. routes.ts applies requireAuth for /api/chatbots.
 */
import { chatbotsContract, SITE_CHATBOT_PROBLEM_MESSAGES } from '@gruenerator/contracts';
import { createExpressEndpoints, initServer } from '@ts-rest/express';

import { mayUseChatbots, trialChatbot } from '../../services/sites/chatbot/botAccess.js';
import { answerChatbotTrial } from '../../services/sites/chatbot/botAnswer.js';
import {
  accessChatbot,
  createChatbot,
  getChatbot,
  listChatbots,
  removeChatbot,
  saveChatbot,
} from '../../services/sites/chatbot/siteChatbots.js';
import { logContractValidationError } from '../../utils/contractValidationLogger.js';
import { createLogger } from '../../utils/logger.js';

import type { UserProfile } from '../../services/user/types.js';
import type { Application, Request } from 'express';

const log = createLogger('chatbotsContract');
const s = initServer();

const UNAUTHENTICATED = { status: 401 as const, body: { error: 'Nicht authentifiziert' } };
const NOT_AVAILABLE = {
  status: 404 as const,
  body: { error: 'Chatbots gibt es noch nicht für alle.' },
};
const NOT_FOUND = { status: 404 as const, body: { error: 'Chatbot nicht gefunden' } };
const FORBIDDEN = {
  status: 403 as const,
  body: { error: 'Dafür fehlt dir die Berechtigung' },
};

const userIdOf = (req: Request): string | undefined => (req.user as UserProfile | undefined)?.id;

function denied(reason: 'not_found' | 'forbidden') {
  return reason === 'forbidden' ? FORBIDDEN : NOT_FOUND;
}

export const chatbotsContractRouter = s.router(chatbotsContract, {
  listChatbots: async ({ req }) => {
    try {
      const userId = userIdOf(req);
      if (!userId) return UNAUTHENTICATED;
      if (!(await mayUseChatbots(userId))) return NOT_AVAILABLE;
      return { status: 200 as const, body: await listChatbots(userId) };
    } catch (error) {
      log.error('Error listing chatbots:', error);
      return { status: 500 as const, body: { error: 'Fehler beim Laden der Chatbots' } };
    }
  },

  createChatbot: async ({ req, body }) => {
    try {
      const userId = userIdOf(req);
      if (!userId) return UNAUTHENTICATED;
      if (!(await mayUseChatbots(userId))) return NOT_AVAILABLE;
      const result = await createChatbot(userId, body);
      if (!result.ok) return { status: 400 as const, body: { error: result.error } };
      return { status: 201 as const, body: result.response };
    } catch (error) {
      log.error('Error creating chatbot:', error);
      return { status: 500 as const, body: { error: 'Fehler beim Anlegen des Chatbots' } };
    }
  },

  getChatbot: async ({ req, params }) => {
    try {
      const userId = userIdOf(req);
      if (!userId) return UNAUTHENTICATED;
      if (!(await mayUseChatbots(userId))) return NOT_AVAILABLE;
      const access = await accessChatbot(params.id, userId);
      if (!access.ok) return denied(access.reason);
      const response = await getChatbot(params.id, userId);
      return response ? { status: 200 as const, body: response } : NOT_FOUND;
    } catch (error) {
      log.error('Error loading chatbot:', error);
      return { status: 500 as const, body: { error: 'Fehler beim Laden des Chatbots' } };
    }
  },

  setChatbot: async ({ req, params, body }) => {
    try {
      const userId = userIdOf(req);
      if (!userId) return UNAUTHENTICATED;
      if (!(await mayUseChatbots(userId))) return NOT_AVAILABLE;
      const access = await accessChatbot(params.id, userId);
      if (!access.ok) return denied(access.reason);
      const result = await saveChatbot(access.row, userId, body);
      if (!result.ok) return { status: 400 as const, body: { error: result.error } };
      return { status: 200 as const, body: result.response };
    } catch (error) {
      log.error('Error saving chatbot:', error);
      return { status: 500 as const, body: { error: 'Fehler beim Speichern des Chatbots' } };
    }
  },

  tryChatbot: async ({ req, res, params }) => {
    try {
      const userId = userIdOf(req);
      if (!userId) return UNAUTHENTICATED;
      if (!(await mayUseChatbots(userId))) return NOT_AVAILABLE;
      const access = await accessChatbot(params.id, userId);
      if (!access.ok) return denied(access.reason);
      const verdict = await trialChatbot(access.row);
      if (!verdict.ok) {
        return {
          status: 409 as const,
          body: { error: SITE_CHATBOT_PROBLEM_MESSAGES[verdict.problem] },
        };
      }
      // Streams the answer itself (or a refusal); the empty 200 below is then a no-op.
      await answerChatbotTrial(req, res, verdict.bot, access.site?.title ?? null, userId);
      return { status: 200 as const, body: undefined };
    } catch (error) {
      log.error('Error trying chatbot:', error);
      if (res.headersSent) return { status: 200 as const, body: undefined };
      return { status: 500 as const, body: { error: 'Der Probelauf ist fehlgeschlagen' } };
    }
  },

  removeChatbot: async ({ req, params }) => {
    try {
      const userId = userIdOf(req);
      if (!userId) return UNAUTHENTICATED;
      if (!(await mayUseChatbots(userId))) return NOT_AVAILABLE;
      const access = await accessChatbot(params.id, userId);
      if (!access.ok) return denied(access.reason);
      if (!(await removeChatbot(access.row.id))) return NOT_FOUND;
      return { status: 204 as const, body: undefined };
    } catch (error) {
      log.error('Error removing chatbot:', error);
      return { status: 500 as const, body: { error: 'Fehler beim Entfernen des Chatbots' } };
    }
  },
});

export function mountChatbotsContractRouter(app: Application): void {
  createExpressEndpoints(chatbotsContract, chatbotsContractRouter, app, {
    requestValidationErrorHandler: logContractValidationError(log, 'chatbotsContract'),
  });
}
