/**
 * The way from the first cut to a version, and what happens when one change on
 * it is taken back. Nothing is inverted: the changes since the first cut are
 * applied again without the ones taken back. So two changes undo independently,
 * whatever their order, and a later change that needs an undone one shows up
 * as a failing op instead of a silently broken plan.
 */
import { randomUUID } from 'node:crypto';

import { type VideoAiEdl, type VideoAiOp, type VideoAiRound } from '@gruenerator/contracts';

import { applyOps, overlayAt, summarizeOps, type OpsResult } from './applyOps.js';
import { type StoredVideoAiChange, type StoredVideoAiVersion } from './projectTypes.js';
import { type TranscriptUnit } from './transcriptUnits.js';

export const DIRECT_REMOVED_REASON = 'Von dir entfernt';
export const REVISED_REASON = 'In der Korrektur entfernt';

const shortId = (): string => randomUUID().slice(0, 8);

/** Ops as they are stored: overlays by id, and a new overlay with one. */
export function pinOverlayIds(edl: VideoAiEdl, ops: readonly VideoAiOp[]): VideoAiOp[] {
  return ops.map((op) => {
    if (op.kind === 'add_overlay') {
      return { ...op, overlay: { ...op.overlay, id: `o-${shortId()}` } };
    }
    if (op.kind !== 'update_overlay' && op.kind !== 'remove_overlay') return op;
    const overlayId = edl.overlays[overlayAt(edl, op)]?.id;
    return overlayId ? { ...op, index: null, overlayId } : op;
  });
}

const quote = (text: string): string =>
  `„${text.length > 60 ? `${text.slice(0, 59).trimEnd()}…` : text}“`;

function changeLabel(ops: readonly VideoAiOp[]): string {
  const [op] = ops;
  if (ops.length > 1) {
    return op.kind === 'remove_segment'
      ? `${ops.length} Sätze raus`
      : `${ops.length} Sätze zurückgeholt`;
  }
  switch (op.kind) {
    case 'remove_segment':
      return 'Ein Satz raus';
    case 'correct_caption':
      return `Untertitel: ${quote(op.to)}`;
    case 'set_hook_title':
      return `Titel: ${quote(op.text)}`;
    default:
      return summarizeOps([op]);
  }
}

/** A round as the changes a person sees: sentences out are one change, the rest one each. */
export function toChanges(ops: readonly VideoAiOp[]): StoredVideoAiChange[] {
  const groups: VideoAiOp[][] = [];
  for (const kind of ['remove_segment', 'restore_unit'] as const) {
    const same = ops.filter((op) => op.kind === kind);
    if (same.length > 0) groups.push(same);
  }
  for (const op of ops) {
    if (op.kind !== 'remove_segment' && op.kind !== 'restore_unit') groups.push([op]);
  }
  return groups.map((group) => ({ id: shortId(), label: changeLabel(group), ops: group }));
}

/** From the version the changes start at up to `current`, oldest first. */
export function chainTo(
  versions: readonly StoredVideoAiVersion[],
  current: StoredVideoAiVersion
): StoredVideoAiVersion[] {
  const byNumber = new Map(versions.map((v) => [v.version, v]));
  const chain = [current];
  for (let v = current; v.base !== undefined;) {
    const base = byNumber.get(v.base);
    // The oldest versions go once there are too many; the replay then starts later.
    if (!base) break;
    chain.unshift(base);
    v = base;
  }
  return chain;
}

/** The plan of the chain without the changes in `undone`. */
export function replay(
  chain: readonly StoredVideoAiVersion[],
  undone: ReadonlySet<string>,
  units: ReadonlyMap<string, TranscriptUnit>,
  reelUnitIds: readonly string[] = [...units.keys()]
): OpsResult {
  const [root, ...steps] = chain;
  let state: OpsResult = applyOps(root.edl, [], {
    units,
    reelUnitIds,
    omitted: root.omitted,
    removedReason: DIRECT_REMOVED_REASON,
  });
  for (const step of steps) {
    if (!state.ok) return state;
    const ops = (step.changes ?? []).filter((c) => !undone.has(c.id)).flatMap((c) => c.ops);
    if (ops.length === 0) continue;
    state = applyOps(state.edl, ops, {
      units,
      reelUnitIds,
      omitted: state.omitted,
      removedReason: step.round ? REVISED_REASON : DIRECT_REMOVED_REASON,
    });
  }
  return state;
}

/** The change if it belongs to a step after the first one of the chain: only those can be replayed. */
export function findChange(
  chain: readonly StoredVideoAiVersion[],
  changeId: string
): StoredVideoAiChange | null {
  for (const step of chain.slice(1)) {
    const change = step.changes?.find((c) => c.id === changeId);
    if (change) return change;
  }
  return null;
}

/** The rounds in words on the way to `current`, for the conversation on the page. */
export function conversationOf(
  versions: readonly StoredVideoAiVersion[],
  current: StoredVideoAiVersion
): VideoAiRound[] {
  const undone = new Set(current.undone ?? []);
  return chainTo(versions, current).flatMap((v) =>
    v.round
      ? [
          {
            version: v.version,
            ...v.round,
            changes: (v.changes ?? []).map(({ id, label }) => ({
              id,
              label,
              active: !undone.has(id),
            })),
          },
        ]
      : []
  );
}
