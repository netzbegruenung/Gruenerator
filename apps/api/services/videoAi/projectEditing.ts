/**
 * Everything that changes a ready project: direct ops from the preview (free,
 * no model), correction rounds with Gemma, taking a single change back. Each round is a new version on top of the one the page
 * showed (`baseVersion`); a second tab that got there first wins and this one
 * gets a 409.
 */
import { isDeepStrictEqual } from 'node:util';

import {
  type ApplyVideoAiOpsBody,
  type ReviseVideoAiBody,
  type SetVideoAiChangeBody,
  type VideoAiEdl,
} from '@gruenerator/contracts';

import { createLogger } from '../../utils/logger.js';
import { getTreeBudget, TREE_COST_VIDEO_AI_REVISION } from '../trees/index.js';

import { applyOps, summarizeOps } from './applyOps.js';
import { checkDesign } from './decideDesign.js';
import { reserveVideoAiTrees } from './defaults.js';
import {
  chainTo,
  DIRECT_REMOVED_REASON,
  findChange,
  pinOverlayIds,
  replay,
  toChanges,
} from './history.js';
import { cutSeconds, planContext, validationContext, type PlanContext } from './projectContext.js';
import {
  appendVersion,
  HIGHLIGHTS_NO_CUT_MESSAGE,
  isHighlightsParent,
  loadOwnProjectRow,
  type ProjectRow,
} from './projectRepository.js';
import { type StoredVideoAiAnalysis, type StoredVideoAiVersion } from './projectTypes.js';
import { reviseEdl, type ReviseInput, type Revision } from './reviseEdl.js';
import { ensureScenes } from './scenes.js';
import { reelScope } from './themes/reelScope.js';
import { buildTimeline } from './timeline.js';
import { validateEdl } from './validateEdl.js';

const log = createLogger('videoAiEditing');

export type EditFailure = { ok: false; status: 400 | 404 | 409 | 429 | 503; error: string };

const fail = (status: EditFailure['status'], error: string): EditFailure => ({
  ok: false,
  status,
  error,
});

const NOT_FOUND = fail(404, 'KI-Schnitt nicht gefunden.');

export interface Editable {
  row: ProjectRow;
  analysis: StoredVideoAiAnalysis;
  current: StoredVideoAiVersion;
  /** Everything the person may use, other topics included. */
  ctx: PlanContext;
  /** The sentences of this reel's topics. */
  reelUnitIds: string[];
}

/** The project if it can take another round on top of `baseVersion`. */
export async function loadEditable(
  id: string,
  userId: string,
  baseVersion: number | null
): Promise<{ ok: true; value: Editable } | EditFailure> {
  const row = await loadOwnProjectRow(id, userId);
  if (!row) return NOT_FOUND;
  const current = row.versions.find((v) => v.version === row.current_version);
  if (row.status === 'ready' && isHighlightsParent(row)) {
    return fail(409, HIGHLIGHTS_NO_CUT_MESSAGE);
  }
  // A cut stays editable while the worker looks at files added to it.
  if (!row.analysis || !current) {
    return fail(409, 'Der KI-Schnitt ist noch nicht fertig.');
  }
  if (baseVersion !== null && baseVersion !== current.version) {
    return fail(409, 'Inzwischen gibt es eine neuere Version. Lade die Seite neu.');
  }
  const ctx = planContext(row, row.analysis, null);
  const reelUnitIds = planContext(row, row.analysis).ordered.map((u) => u.id);
  const edl = ensureScenes(current.edl, reelUnitIds);
  return {
    ok: true,
    value: { row, analysis: row.analysis, current: { ...current, edl }, ctx, reelUnitIds },
  };
}

function nextVersion(row: ProjectRow): number {
  return Math.max(0, ...row.versions.map((v) => v.version)) + 1;
}

async function store(
  editable: Editable,
  userId: string,
  version: Omit<StoredVideoAiVersion, 'version' | 'createdAt' | 'base'>
): Promise<{ ok: true; row: ProjectRow } | EditFailure> {
  const row = await appendVersion(editable.row.id, userId, editable.current.version, {
    undone: editable.current.undone ?? [],
    ...version,
    base: editable.current.version,
    version: nextVersion(editable.row),
    createdAt: new Date().toISOString(),
    seconds: cutSeconds(version.edl, editable.ctx.units, editable.analysis),
  });
  return row
    ? { ok: true, row }
    : fail(409, 'Inzwischen gibt es eine neuere Version. Lade die Seite neu.');
}

/** The same rules as the first cut, except length: after it, the person decides. */
function planProblems(editable: Editable, edl: VideoAiEdl): string[] {
  const valid = validateEdl(edl, validationContext(editable.row, editable.ctx, null), {
    baseline: editable.current.edl,
  });
  return [...checkDesign(edl, editable.ctx.designBase), ...(valid.ok ? [] : valid.errors)];
}

export async function applyDirectOps(
  id: string,
  userId: string,
  body: ApplyVideoAiOpsBody
): Promise<{ ok: true; row: ProjectRow } | EditFailure> {
  const loaded = await loadEditable(id, userId, body.baseVersion);
  if (!loaded.ok) return loaded;
  const { value } = loaded;
  const ops = pinOverlayIds(value.current.edl, body.ops);
  const applied = applyOps(value.current.edl, ops, {
    units: value.ctx.units,
    reelUnitIds: value.reelUnitIds,
    omitted: value.current.omitted,
    removedReason: DIRECT_REMOVED_REASON,
  });
  if (!applied.ok) return fail(400, applied.error);
  const problems = planProblems(value, applied.edl);
  if (problems.length > 0) return fail(400, problems.join(' '));
  return store(value, userId, {
    edl: applied.edl,
    omitted: applied.omitted,
    summary: body.summary ?? summarizeOps(ops),
    rationale: value.current.rationale,
    changes: toChanges(ops),
  });
}

const SAME_SPOT =
  'Eine spätere Änderung betrifft dieselbe Stelle. Nimm zuerst die zurück oder geh über die Versionen.';

/** Takes one change on the way to the current version back, or puts it on again. */
export async function setChange(
  id: string,
  userId: string,
  changeId: string,
  body: SetVideoAiChangeBody
): Promise<{ ok: true; row: ProjectRow } | EditFailure> {
  const loaded = await loadEditable(id, userId, body.baseVersion);
  if (!loaded.ok) return loaded;
  const { value } = loaded;
  const chain = chainTo(value.row.versions, value.current);
  const change = findChange(chain, changeId);
  if (!change) return fail(404, 'Diese Änderung gibt es in dieser Version nicht.');
  const undone = new Set(value.current.undone ?? []);
  if (undone.has(changeId) !== body.active) return { ok: true, row: value.row };
  if (body.active) undone.delete(changeId);
  else undone.add(changeId);

  const result = replay(chain, undone, value.ctx.units, value.reelUnitIds);
  if (
    !result.ok ||
    isDeepStrictEqual(result.edl, value.current.edl) ||
    planProblems(value, result.edl).length > 0
  ) {
    return fail(409, SAME_SPOT);
  }
  return store(value, userId, {
    edl: result.edl,
    omitted: result.omitted,
    summary: `${body.active ? 'Wieder an' : 'Zurück'}: ${change.label}`.slice(0, 80),
    rationale: value.current.rationale,
    undone: [...undone],
  });
}

export async function reviseProject(
  id: string,
  userId: string,
  body: ReviseVideoAiBody,
  revise: (input: ReviseInput) => Promise<Revision> = reviseEdl
): Promise<{ ok: true; row: ProjectRow; reply: string } | EditFailure> {
  const loaded = await loadEditable(id, userId, body.baseVersion);
  if (!loaded.ok) return loaded;
  const { value } = loaded;
  if (body.sceneId && !value.current.edl.scenes?.some((s) => s.id === body.sceneId)) {
    return fail(409, 'Diese Szene gibt es nicht mehr. Lade die Seite neu.');
  }

  const reservation = await reserveVideoAiTrees(userId, TREE_COST_VIDEO_AI_REVISION);
  if (!reservation.ok) return fail(reservation.status, reservation.error);
  const refund = () =>
    getTreeBudget().release(userId, TREE_COST_VIDEO_AI_REVISION, reservation.day);

  // The model sees this reel's topics only, plus what the person put in.
  const ctx = planContext(
    value.row,
    value.analysis,
    reelScope(value.row.themes, value.current.edl)
  );
  let revision: Revision;
  try {
    revision = await revise({
      current: value.current,
      timeline: buildTimeline({
        unitIds: value.current.edl.segments.map((s) => s.unitId),
        units: value.ctx.units,
        clipDurations: new Map(value.analysis.clips.map((c) => [c.clipId, c.duration])),
      }),
      ctx,
      validation: validationContext(value.row, ctx, null),
      feedback: body.feedback,
      times: body.times ?? [],
      sceneId: body.sceneId ?? null,
      locale: value.row.locale,
    });
  } catch (error) {
    log.warn(`Revision of ${id} failed: ${(error as Error).message}`);
    await refund();
    return fail(
      503,
      'Die Korrektur hat diesmal nicht geklappt. Formulier den Wunsch etwas anders oder ändere es direkt.'
    );
  }

  // The model was asked and answered; the tenth of a Baum stays booked.
  if (!revision.changed) return { ok: true, row: value.row, reply: revision.reply };

  let stored: Awaited<ReturnType<typeof store>>;
  try {
    stored = await store(value, userId, {
      edl: revision.edl,
      omitted: revision.omitted,
      summary: revision.summary,
      rationale: value.current.rationale,
      changes: toChanges(revision.ops),
      round: { feedback: body.feedback, reply: revision.reply, sceneId: body.sceneId ?? null },
    });
  } catch (error) {
    // A DB error, not a lost race: nothing was stored, so nothing is charged.
    await refund();
    throw error;
  }
  if (!stored.ok) {
    await refund();
    return stored;
  }
  return { ok: true, row: stored.row, reply: revision.reply };
}
