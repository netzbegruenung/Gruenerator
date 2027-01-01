/**
 * ts-rest contract for the Chatbots of a person (`/api/chatbots`): the standalone ones and those
 * of the Websites she administers. routes.ts applies requireAuth for /api/chatbots. 404 on every
 * route means Chatbots are not (yet) available to the caller; the web hides its section then.
 * The Chatbot of one Website stays reachable under `/api/sites/:id/chatbot` (`sitesContract`).
 */
import { initContract } from '@ts-rest/core';
import { z } from 'zod';

import {
  chatbotListResponseSchema,
  siteChatbotResponseSchema,
  siteChatbotSettingsSchema,
  siteChatbotTrialSchema,
} from '../schemas/siteChatbot.js';
import { sitesErrorSchema } from '../schemas/sites.js';

const c = initContract();

const idParams = z.object({ id: z.string().guid() });

export const chatbotsContract = c.router({
  /** GET /api/chatbots — own Chatbots plus those of Websites the caller administers. */
  listChatbots: {
    method: 'GET',
    path: '/api/chatbots',
    responses: {
      200: chatbotListResponseSchema,
      401: sitesErrorSchema,
      404: sitesErrorSchema,
      500: sitesErrorSchema,
    },
    summary: 'List the Chatbots of the caller',
  },

  /** POST /api/chatbots — a standalone Chatbot; 400 on a foreign notebook, a bad domain or the limit. */
  createChatbot: {
    method: 'POST',
    path: '/api/chatbots',
    body: siteChatbotSettingsSchema,
    responses: {
      201: siteChatbotResponseSchema,
      400: sitesErrorSchema,
      401: sitesErrorSchema,
      404: sitesErrorSchema,
      500: sitesErrorSchema,
    },
    summary: 'Create a standalone Chatbot',
  },

  getChatbot: {
    method: 'GET',
    path: '/api/chatbots/:id',
    pathParams: idParams,
    responses: {
      200: siteChatbotResponseSchema,
      401: sitesErrorSchema,
      403: sitesErrorSchema,
      404: sitesErrorSchema,
      500: sitesErrorSchema,
    },
    summary: 'Get a Chatbot',
  },

  /** PUT /api/chatbots/:id — replace the settings. The caller becomes the paying owner. */
  setChatbot: {
    method: 'PUT',
    path: '/api/chatbots/:id',
    pathParams: idParams,
    body: siteChatbotSettingsSchema,
    responses: {
      200: siteChatbotResponseSchema,
      400: sitesErrorSchema,
      401: sitesErrorSchema,
      403: sitesErrorSchema,
      404: sitesErrorSchema,
      500: sitesErrorSchema,
    },
    summary: 'Change a Chatbot',
  },

  /**
   * POST /api/chatbots/:id/try — eine Probefrage im Editor (SSE wie die Besucherseite, dazu der
   * Notebook-Name je Quelle). Zählt gegen die Nutzung der Person, nie gegen die Besucherlimits.
   */
  tryChatbot: {
    method: 'POST',
    path: '/api/chatbots/:id/try',
    pathParams: idParams,
    body: siteChatbotTrialSchema,
    responses: {
      200: c.noBody(),
      400: sitesErrorSchema,
      401: sitesErrorSchema,
      403: sitesErrorSchema,
      404: sitesErrorSchema,
      409: sitesErrorSchema,
      429: sitesErrorSchema,
      500: sitesErrorSchema,
      503: sitesErrorSchema,
    },
    summary: 'Try a Chatbot (SSE)',
  },

  removeChatbot: {
    method: 'DELETE',
    path: '/api/chatbots/:id',
    pathParams: idParams,
    body: c.noBody(),
    responses: {
      204: c.noBody(),
      401: sitesErrorSchema,
      403: sitesErrorSchema,
      404: sitesErrorSchema,
      500: sitesErrorSchema,
    },
    summary: 'Remove a Chatbot',
  },
});
