import { toChatbotHistory } from '@gruenerator/chat/runtime/siteChatbotHistory';

import { type BotConfig } from './botConfig';
import { SIMPLER_PROMPT } from './botText';

const FALLBACK_ERROR = 'Der Chatbot ist gerade nicht verfügbar.';

type PayloadMessage = { role?: unknown; content?: unknown };

const userText = (message: PayloadMessage | undefined) =>
  message?.role === 'user' && typeof message.content === 'string' ? message.content : null;

/**
 * The newest question and, before it, the turns the server may use to understand a follow-up.
 * „Einfacher erklären“ is no question of its own: the question it refers to (the newest real one)
 * goes out again, flagged `simple`, with the turns before that one.
 */
function questionAndHistory(body: unknown) {
  if (typeof body !== 'string') return { question: '', history: [], simple: false };
  const payload = JSON.parse(body) as { messages?: PayloadMessage[] };
  const messages = payload.messages ?? [];
  const newest = userText(messages.at(-1)) ?? '';
  if (newest === SIMPLER_PROMPT) {
    let at = messages.length - 1;
    while (at >= 0 && [null, SIMPLER_PROMPT].includes(userText(messages[at]))) at -= 1;
    if (at >= 0) {
      return {
        question: userText(messages[at]) ?? '',
        history: toChatbotHistory(messages.slice(0, at)),
        simple: true,
      };
    }
  }
  return {
    question: newest,
    history: toChatbotHistory(messages.slice(0, -1)),
    simple: false,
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
 * POSTs `body` plus the page token to the Chatbot. A page token that ran out lately comes back as
 * a 403 carrying a fresh one: the config keeps it (the thumbs use it too) and the request goes
 * out once more. Returns the last response; a refusal stays a non-OK response.
 */
export async function postToChatbot(
  config: BotConfig,
  url: string,
  body: Record<string, unknown>,
  init: RequestInit = {}
): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set('Content-Type', 'application/json');
  const send = () =>
    fetch(url, {
      ...init,
      method: 'POST',
      credentials: 'omit',
      headers,
      body: JSON.stringify({ ...body, token: config.token }),
    });
  const response = await send();
  if (response.status !== 403) return response;
  const refusal = (await response
    .clone()
    .json()
    .catch(() => null)) as { token?: unknown } | null;
  if (typeof refusal?.token !== 'string') return response;
  config.token = refusal.token;
  return send();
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
    const response = await postToChatbot(config, url, questionAndHistory(options?.body), {
      ...(options?.signal ? { signal: options.signal } : {}),
      ...(options?.headers ? { headers: options.headers } : {}),
    });
    if (response.ok) return response;
    const refusal = (await response.json().catch(() => null)) as { error?: unknown } | null;
    return errorStream(typeof refusal?.error === 'string' ? refusal.error : FALLBACK_ERROR);
  };
}
