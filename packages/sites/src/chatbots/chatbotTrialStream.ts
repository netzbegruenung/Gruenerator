import { chatbotsContract, type PublicSiteChatbotTurn } from '@gruenerator/contracts';
import { getApiLocale, getGlobalApiClient, stripApiPrefix } from '@gruenerator/shared/api';

/** A source as the trial run shows it: what a visitor sees, plus the notebook it comes from. */
export interface TrialSource {
  index: string;
  document_title: string;
  cited_text: string;
  source_url: string | null;
  notebook?: string;
}

export type TrialEvent =
  | { type: 'status'; message: string }
  | { type: 'delta'; text: string }
  | { type: 'done'; answer: string; sources: TrialSource[] };

const FAILED = 'Der Probelauf ist fehlgeschlagen. Versuch es noch einmal.';

export class ChatbotTrialError extends Error {}

function parseFrame(frame: string): { event: string; data: unknown } | null {
  let event = 'message';
  const lines: string[] = [];
  for (const line of frame.split('\n')) {
    if (line.startsWith('event:')) event = line.slice(6).trim();
    else if (line.startsWith('data:')) lines.push(line.slice(line.startsWith('data: ') ? 6 : 5));
  }
  if (lines.length === 0) return null;
  try {
    return { event, data: JSON.parse(lines.join('\n')) as unknown };
  } catch {
    return null;
  }
}

const str = (value: unknown, key: string): string => {
  const v =
    typeof value === 'object' && value !== null ? (value as Record<string, unknown>)[key] : '';
  return typeof v === 'string' ? v : '';
};

/**
 * Asks the saved Chatbot as its owner (`POST /api/chatbots/:id/try`) and reports the stream.
 * Throws `ChatbotTrialError` with the server's message for a refusal (limit, no sources …).
 */
export async function streamChatbotTrial(
  chatbotId: string,
  question: string,
  history: PublicSiteChatbotTurn[],
  onEvent: (event: TrialEvent) => void,
  signal: AbortSignal
): Promise<void> {
  const path = stripApiPrefix(chatbotsContract.tryChatbot.path.replace(':id', chatbotId));
  const response = await fetch(`${getGlobalApiClient().defaults.baseURL ?? ''}${path}`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', 'X-User-Locale': getApiLocale() },
    body: JSON.stringify({ question, history }),
    signal,
  });
  if (!response.ok || !response.body) {
    const body = (await response.json().catch(() => null)) as unknown;
    throw new ChatbotTrialError(str(body, 'error') || FAILED);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  const handle = (frame: string): boolean => {
    const parsed = parseFrame(frame);
    if (!parsed) return false;
    const { event, data } = parsed;
    if (event === 'search_start' || event === 'response_start') {
      onEvent({ type: 'status', message: str(data, 'message') });
    } else if (event === 'text_delta') {
      onEvent({ type: 'delta', text: str(data, 'text') });
    } else if (event === 'completion') {
      const citations = (data as { citations?: unknown }).citations;
      onEvent({
        type: 'done',
        answer: str(data, 'answer'),
        sources: Array.isArray(citations) ? (citations as TrialSource[]) : [],
      });
      return true;
    } else if (event === 'error') {
      throw new ChatbotTrialError(str(data, 'error') || FAILED);
    }
    return false;
  };

  for (;;) {
    const { done, value } = await reader.read();
    buffer += decoder.decode(value, { stream: !done }).replace(/\r\n?/g, '\n');
    const frames = buffer.split('\n\n');
    buffer = frames.pop() ?? '';
    for (const frame of frames) if (handle(frame)) return;
    if (done) break;
  }
  if (buffer.trim() && handle(buffer)) return;
  throw new ChatbotTrialError(FAILED);
}
