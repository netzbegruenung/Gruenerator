// Where a sharepic turn draws its picture, and which of its prose folds away.
//
// Platform-neutral (no react/DOM), like runActivityView: the rules read the
// message parts and nothing else.
//
// A loop turn that makes a sharepic reads like ChatGPT's: one sentence on how
// the picture is designed („Ich gestalte es im quadratischen Format …"), then
// the picture drawing itself, then whatever the model says after. Once the
// turn is done the opening sentence has served its purpose and folds into the
// „Gearbeitet für …" row; the picture is the answer.

interface PartLike {
  readonly type: string;
  readonly toolName?: string;
  readonly toolCallId?: string;
  readonly text?: unknown;
}

const SHAREPIC_TOOL = 'sharepic';

/** The last `sharepic` call of the turn — the one that shows the variants. */
export function lastSharepicToolCallId(parts: ReadonlyArray<PartLike>): string | null {
  for (let i = parts.length - 1; i >= 0; i--) {
    const part = parts[i];
    if (part?.type === 'tool-call' && part.toolName === SHAREPIC_TOOL && part.toolCallId) {
      return part.toolCallId;
    }
  }
  return null;
}

export interface SharepicPreamble {
  /** The opening prose, joined — what the folded row reveals. */
  readonly text: string;
  /** Text parts with an index below this one belong to the preamble. */
  readonly beforeIndex: number;
}

/**
 * The prose before the turn's first `sharepic` call, once the turn is done —
 * or null: still running (the sentence is what the person reads while the
 * picture draws), no sharepic call, or no prose before it.
 */
export function selectSharepicPreamble(
  parts: ReadonlyArray<PartLike>,
  isRunning: boolean
): SharepicPreamble | null {
  if (isRunning) return null;
  const callIndex = parts.findIndex((p) => p.type === 'tool-call' && p.toolName === SHAREPIC_TOOL);
  if (callIndex < 0) return null;
  const text = parts
    .slice(0, callIndex)
    .map((p) => (p.type === 'text' && typeof p.text === 'string' ? p.text.trim() : ''))
    .filter((t) => t.length > 0)
    .join(' ');
  return text.length > 0 ? { text, beforeIndex: callIndex } : null;
}
