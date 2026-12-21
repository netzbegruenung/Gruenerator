import { type BotConfig } from './botConfig';

const FALLBACK_ERROR = 'Der Chatbot ist gerade nicht verfügbar.';

function lastUserQuestion(body: unknown): string {
  if (typeof body !== 'string') return '';
  const payload = JSON.parse(body) as { messages?: Array<{ role?: unknown; content?: unknown }> };
  const last = payload.messages?.at(-1);
  return last?.role === 'user' && typeof last.content === 'string' ? last.content : '';
}

/** A refusal as the one event the notebook adapter shows as the answer's error. */
function errorStream(message: string): Response {
  return new Response(`event: error\ndata: ${JSON.stringify({ error: message })}\n\n`, {
    status: 200,
    headers: { 'Content-Type': 'text/event-stream' },
  });
}

/**
 * The notebook adapter posts its full chat payload; a Chatbot takes only the question and the
 * page token. A refusal (limit, expired token) comes back as JSON with a German sentence, which
 * the adapter would replace by a generic HTTP message, so it is handed on as a stream error.
 */
export function createVisitorFetch(config: BotConfig) {
  return async (url: string, options?: RequestInit): Promise<Response> => {
    if (url !== config.chatPath) return fetch(url, options);
    const response = await fetch(url, {
      ...options,
      credentials: 'omit',
      body: JSON.stringify({ question: lastUserQuestion(options?.body), token: config.token }),
    });
    if (response.ok) return response;
    const refusal = (await response.json().catch(() => null)) as { error?: unknown } | null;
    return errorStream(typeof refusal?.error === 'string' ? refusal.error : FALLBACK_ERROR);
  };
}
