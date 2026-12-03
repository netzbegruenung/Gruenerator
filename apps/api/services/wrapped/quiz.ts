/**
 * Guess questions for Grünerator Wrapped, generated together with the numbers
 * they ask about and frozen with them. Pure functions.
 *
 * A question only exists when its answer is clear: the leader has to be ahead
 * of the runner-up by LEAD_RATIO, otherwise a quiz would "mark wrong" an
 * answer that is practically a tie.
 */
import { isCreationTool, type WrappedChatTool, type WrappedQuiz } from '@gruenerator/contracts';

export const LEAD_RATIO = 1.15;
const PICK_OPTIONS = 4;

/** Stable position for the answer, so a recompute does not reshuffle. */
function seededIndex(seed: string, n: number): number {
  let h = 0;
  for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h % n;
}

function placeAnswer<T>(
  answer: T,
  distractors: T[],
  seed: string
): { options: T[]; answer: number } {
  const at = seededIndex(seed, distractors.length + 1);
  const options = [...distractors];
  options.splice(at, 0, answer);
  return { options, answer: at };
}

/**
 * "Which one was the biggest?" over a ranking (largest first). Distractors are
 * the next ranks; with fewer than three of them there is no question.
 */
export function pickLeaderQuiz(
  ranked: ReadonlyArray<{ value: string; count: number }>,
  seed: string
): WrappedQuiz | null {
  const [top, second] = ranked;
  if (!top || !second || ranked.length < PICK_OPTIONS) return null;
  if (top.count < second.count * LEAD_RATIO) return null;
  const distractors = ranked.slice(1, PICK_OPTIONS).map((r) => r.value);
  return { kind: 'pick', ...placeAnswer(top.value, distractors, seed) };
}

/** "Was hat der Chat (neben Texten) am häufigsten erstellt?" — creation kinds only. */
export function creationQuiz(
  tools: ReadonlyArray<{ tool: WrappedChatTool; count: number }>,
  seed: string
): WrappedQuiz | null {
  return pickLeaderQuiz(
    tools.filter((t) => isCreationTool(t.tool)).map((t) => ({ value: t.tool, count: t.count })),
    seed
  );
}

/** "Which word is typical of us?" — distractors are other Landesverbände's typical words. */
export function pickTermQuiz(
  answer: string | null,
  ownWords: ReadonlySet<string>,
  foreignWords: readonly string[],
  seed: string
): WrappedQuiz | null {
  if (!answer) return null;
  const distractors = [...new Set(foreignWords)]
    .filter((w) => !ownWords.has(w))
    .sort((a, b) => seededIndex(`${seed}:${a}`, 997) - seededIndex(`${seed}:${b}`, 997))
    .slice(0, PICK_OPTIONS - 1);
  if (distractors.length < PICK_OPTIONS - 1) return null;
  return { kind: 'pick', ...placeAnswer(answer, distractors, seed) };
}

export function roundSignificant(value: number): number {
  if (value <= 0) return 0;
  const magnitude = 10 ** (Math.floor(Math.log10(value)) - 1);
  return Math.round(value / magnitude) * magnitude;
}

const ESTIMATE_LADDERS: ReadonlyArray<readonly number[]> = [
  [0.01, 0.1, 1, 10],
  [0.1, 1, 10, 100],
  [1, 10, 100, 1000],
];

/** Orders of magnitude, ascending; the true value sits at a seeded rung. */
export function estimateQuiz(value: number, seed: string): WrappedQuiz | null {
  if (!(value > 0)) return null;
  const ladder = ESTIMATE_LADDERS[seededIndex(seed, ESTIMATE_LADDERS.length)] ?? [0.1, 1, 10, 100];
  const options = ladder.map((factor) => roundSignificant(value * factor));
  return { kind: 'estimate', options, answer: ladder.indexOf(1) };
}
