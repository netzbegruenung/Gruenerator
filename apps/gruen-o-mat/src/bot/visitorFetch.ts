import { toChatbotHistory } from '@gruenerator/chat/runtime/siteChatbotHistory';

import { type BotConfig } from './botConfig';

const FALLBACK_ERROR = 'Der Chatbot ist gerade nicht verfügbar.';

/** The newest question and, before it, the turns the server may use to understand a follow-up. */
function questionAndHistory(body: unknown) {
  if (typeof body !== 'string') return { question: '', history: [] };
  const payload = JSON.parse(body) as { messages?: Array<{ role?: unknown; content?: unknown }> };
  const messages = payload.messages ?? [];
  const last = messages.at(-1);
  return {
    question: last?.role === 'user' && typeof last.content === 'string' ? last.content : '',
    history: toChatbotHistory(messages.slice(0, -1)),
  };
}

/** A refusal as the one event the notebook adapter shows as the answer's error. */
function errorStream(message: string): Response {
  return new Response(`event: error\ndata: ${JSON.stringify({ error: message })}\n\n`, {
    status: 200,
    headers: { 'Content-Type': 'text/event-stream' },
  });
}

/**
 * The notebook adapter posts its full chat payload; a Chatbot takes the question, up to three
 * earlier question/answer pairs (text only, cut to length; the server stores none) and the page
 * token. A refusal (limit, expired token) comes back as JSON with a German sentence, which
 * the adapter would replace by a generic HTTP message, so it is handed on as a stream error.
 */
export function createVisitorFetch(config: BotConfig) {
  return async (url: string, options?: RequestInit): Promise<Response> => {
    if (url !== config.chatPath) return fetch(url, options);
    const response = await fetch(url, {
      ...options,
      credentials: 'omit',
      body: JSON.stringify({ ...questionAndHistory(options?.body), token: config.token }),
    });
    if (response.ok) return response;
    const refusal = (await response.json().catch(() => null)) as { error?: unknown } | null;
    return errorStream(typeof refusal?.error === 'string' ? refusal.error : FALLBACK_ERROR);
  };
}
