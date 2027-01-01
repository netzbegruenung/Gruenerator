import { type ThreadMessageLike } from '@assistant-ui/react';

/**
 * The visitor's conversation, kept in this tab only (`sessionStorage` of the chat frame's origin):
 * the server stores nothing, but a page change or a click on a source must not lose it. Only
 * finished question/answer pairs with their sources are kept, at most `MAX_MESSAGES`.
 */
const MAX_MESSAGES = 20;

const keyOf = (chatPath: string) => `gr-chatbot:${chatPath}`;

interface StoredMessage {
  role: 'user' | 'assistant';
  text: string;
  /** The answer's message metadata (sources), as the notebook adapter wrote it. */
  custom?: Record<string, unknown>;
}

function isStored(value: unknown): value is StoredMessage {
  if (typeof value !== 'object' || value === null) return false;
  const m = value as Record<string, unknown>;
  return (m.role === 'user' || m.role === 'assistant') && typeof m.text === 'string';
}

export function loadHistory(chatPath: string): ThreadMessageLike[] {
  try {
    const raw = sessionStorage.getItem(keyOf(chatPath));
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isStored).map((m) => ({
      role: m.role,
      content: [{ type: 'text' as const, text: m.text }],
      ...(m.role === 'assistant' && m.custom ? { metadata: { custom: m.custom } } : {}),
    }));
  } catch {
    return [];
  }
}

/** A message as the thread state shows it; only what the store needs. */
export interface ThreadMessageView {
  role: string;
  content: readonly { type: string; text?: string }[];
  status?: { type: string } | undefined;
  metadata?: { custom?: unknown } | undefined;
}

const textOf = (m: ThreadMessageView) =>
  m.content
    .map((part) => (part.type === 'text' ? (part.text ?? '') : ''))
    .join('')
    .trim();

export function saveHistory(chatPath: string, messages: readonly ThreadMessageView[]): void {
  const kept: StoredMessage[] = [];
  for (let i = 0; i + 1 < messages.length; i++) {
    const asked = messages[i];
    const answered = messages[i + 1];
    if (asked?.role !== 'user' || answered?.role !== 'assistant') continue;
    if (answered.status?.type !== 'complete') continue;
    const question = textOf(asked);
    const answer = textOf(answered);
    if (!question || !answer) continue;
    const custom = answered.metadata?.custom;
    kept.push(
      { role: 'user', text: question },
      {
        role: 'assistant',
        text: answer,
        ...(typeof custom === 'object' && custom !== null
          ? { custom: custom as Record<string, unknown> }
          : {}),
      }
    );
  }
  try {
    sessionStorage.setItem(keyOf(chatPath), JSON.stringify(kept.slice(-MAX_MESSAGES)));
  } catch {
    // Storage full or blocked (third-party frame without storage access): the chat goes on.
  }
}

export function clearHistory(chatPath: string): void {
  try {
    sessionStorage.removeItem(keyOf(chatPath));
  } catch {
    // Nothing kept, nothing to clear.
  }
}
