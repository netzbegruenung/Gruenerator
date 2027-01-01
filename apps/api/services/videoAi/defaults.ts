/**
 * What the KI-Schnitt fills in by itself: the brief the page does not send,
 * and the tree reservation that every model-backed step books first.
 */
import {
  type CreateVideoAiProjectBody,
  type VideoAiBrief,
  type VideoAiMode,
} from '@gruenerator/contracts';

import { getTreeBudget, treeBudgetSpentMessage } from '../trees/index.js';

import { type StoredVideoAiInput } from './projectTypes.js';

/** "60 s" is met from here on; the cut should not pad to hit the number. */
const TARGET_MIN_SHARE = 0.7;

/**
 * The page sends only files (like the reel Grünerator). Defaults: vertical
 * reel, the dynamic talking-head look, the first video's name as title.
 */
export function completeBrief(
  inputs: readonly StoredVideoAiInput[],
  mode: VideoAiMode = 'statement',
  wishes: Pick<CreateVideoAiProjectBody, 'keyterms' | 'topic' | 'targetSeconds'> = {}
): VideoAiBrief {
  const firstClip = inputs.find((i) => i.role === 'footage')?.title ?? '';
  const fromFile = firstClip
    .replace(/\.[a-z0-9]{2,4}$/i, '')
    .trim()
    .slice(0, 120);
  const { keyterms, topic, targetSeconds } = wishes;
  return {
    ...(mode === 'highlights' ? { mode } : {}),
    title: fromFile || 'KI-Schnitt',
    format: '9:16',
    style: 'talking-head-dynamisch',
    ...(keyterms?.length ? { keyterms } : {}),
    ...(topic ? { topic } : {}),
    ...(targetSeconds
      ? {
          target: {
            minSeconds: Math.max(5, Math.round(targetSeconds * TARGET_MIN_SHARE)),
            maxSeconds: targetSeconds,
          },
        }
      : {}),
  };
}

/** Books `units` for today; the caller releases them on `day` when the step fails. */
export async function reserveVideoAiTrees(
  userId: string,
  units: number
): Promise<{ ok: true; day: string } | { ok: false; status: 429 | 503; error: string }> {
  const reservation = await getTreeBudget().reserve(userId, units);
  if (reservation.ok) return { ok: true, day: reservation.status.day };
  return reservation.reason === 'exceeded'
    ? { ok: false, status: 429, error: treeBudgetSpentMessage(reservation.status, units) }
    : {
        ok: false,
        status: 503,
        error: 'Das Kontingent ist gerade nicht lesbar. Bitte versuch es gleich noch einmal.',
      };
}
