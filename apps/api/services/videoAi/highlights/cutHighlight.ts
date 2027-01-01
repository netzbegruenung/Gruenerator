/**
 * Cuts one proposal of a highlights project as a normal KI-Schnitt child
 * project: same sources, the parent's analysis narrowed to the proposal's
 * range (source times unchanged), status `cutting` so the worker skips the
 * analysis and runs stage A with all its validation rules.
 *
 * Race-safe through a row lock on the parent: two parallel clicks on the same
 * proposal queue up on `FOR UPDATE`, the second one then sees `childProjectId`
 * and gets the first one's child back without booking again.
 */
import {
  videoAiBriefSchema,
  videoAiHighlightSchema,
  videoAiTreeUnits,
  type VideoAiHighlight,
} from '@gruenerator/contracts';
import { generateSlugSuffix } from '@gruenerator/shared/utils';

import { getPostgresInstance } from '../../../database/services/PostgresService.js';
import { getTreeBudget } from '../../trees/index.js';
import { reserveVideoAiTrees } from '../defaults.js';
import { hasActiveProject, type ProjectRow } from '../projectRepository.js';
import {
  clipUnits,
  type StoredClipAnalysis,
  type StoredVideoAiAnalysis,
  type StoredVideoAiInput,
} from '../projectTypes.js';

export type CutHighlightResult =
  | { ok: true; projectId: string; slugSuffix: string }
  | { ok: false; status: 404 | 409 | 429 | 503; error: string };

type ParentRow = Pick<
  ProjectRow,
  'id' | 'status' | 'locale' | 'brief' | 'inputs' | 'analysis' | 'highlights'
>;

const NOT_FOUND = {
  ok: false,
  status: 404,
  error: 'KI-Schnitt nicht gefunden.',
} as const;

/**
 * The clip narrowed to the units `fromUnit`…`toUnit`. Words and unit breaks are
 * rebuilt for the range; times stay in source seconds, so the detectors and
 * frame cells of the clip still line up.
 */
export function narrowClipToRange(
  clip: StoredClipAnalysis,
  fromUnit: string,
  toUnit: string
): StoredClipAnalysis | null {
  const units = clipUnits(clip);
  const from = units.findIndex((u) => u.id === fromUnit);
  const to = units.findIndex((u) => u.id === toUnit);
  if (from < 0 || to < from) return null;
  const inRange = units.slice(from, to + 1);
  const unitBreaks: number[] = [];
  const words = inRange.flatMap((unit) => {
    unitBreaks.push(0);
    return unit.words;
  });
  let offset = 0;
  inRange.forEach((unit, i) => {
    unitBreaks[i] = offset;
    offset += unit.words.length;
  });
  return { ...clip, words, unitBreaks };
}

/** Child analysis and inputs, or null when the range does not match the stored analysis. */
export function buildChildMaterial(
  parent: Pick<ParentRow, 'analysis' | 'inputs'>,
  highlight: Pick<VideoAiHighlight, 'fromUnit' | 'toUnit'>
): { analysis: StoredVideoAiAnalysis; inputs: StoredVideoAiInput[] } | null {
  const clipId = highlight.fromUnit.split('.')[0];
  const clip = parent.analysis?.clips.find((c) => c.clipId === clipId);
  if (!parent.analysis || !clip) return null;
  const narrowed = narrowClipToRange(clip, highlight.fromUnit, highlight.toUnit);
  if (!narrowed) return null;
  return {
    analysis: { clips: [narrowed], assets: parent.analysis.assets },
    // The footage input of the range plus the input of every asset the analysis keeps:
    // the timeline resolves an asset's title and share token through the inputs.
    inputs: parent.inputs.filter(
      (i) =>
        i.id === clipId ||
        (i.role !== 'footage' &&
          i.role !== 'broll' &&
          parent.analysis!.assets.some((a) => a.id === i.id))
    ),
  };
}

const LOCK_PARENT_SQL = `SELECT id, status, locale, brief, inputs, analysis, highlights
    FROM video_ai_projects
   WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL
     FOR UPDATE`;

const LIVE_CHILD_SQL = `SELECT id, slug_suffix FROM video_ai_projects
   WHERE id = $1 AND parent_project_id = $2 AND user_id = $3 AND deleted_at IS NULL`;

// The trash restore for this kind is exactly this (restoreOwnedRow).
const RESTORE_CHILD_SQL = `UPDATE video_ai_projects
    SET deleted_at = NULL, updated_at = now()
  WHERE id = $1 AND parent_project_id = $2 AND user_id = $3 AND deleted_at IS NOT NULL
  RETURNING id, slug_suffix`;

const INSERT_CHILD_SQL = `INSERT INTO video_ai_projects
    (user_id, slug_suffix, title, locale, brief, inputs, analysis, status,
     parent_project_id, tree_units, tree_day)
  VALUES ($1, $2, $3, $4, $5, $6, $7, 'cutting', $8, $9, $10)
  RETURNING id`;

const SET_CHILD_SQL = `UPDATE video_ai_projects
    SET highlights = $2::jsonb, updated_at = now()
  WHERE id = $1`;

export async function cutHighlight(
  userId: string,
  parentId: string,
  highlightId: string
): Promise<CutHighlightResult> {
  const postgres = getPostgresInstance();
  let booked: { units: number; day: string } | null = null;
  try {
    const result = await postgres.transaction(async (client): Promise<CutHighlightResult> => {
      const parent = (await postgres.transactionQueryOne(client, LOCK_PARENT_SQL, [
        parentId,
        userId,
      ])) as ParentRow | null;
      if (!parent) return NOT_FOUND;

      // Bad stored JSON must not 500 the request.
      const parsed = videoAiHighlightSchema.array().safeParse(parent.highlights);
      const brief = videoAiBriefSchema.safeParse(parent.brief);
      if (!parsed.success || !brief.success || brief.data.mode !== 'highlights') return NOT_FOUND;
      const highlight = parsed.data.find((h) => h.id === highlightId);
      if (!highlight) return NOT_FOUND;

      if (highlight.childProjectId) {
        const child = (await postgres.transactionQueryOne(client, LIVE_CHILD_SQL, [
          highlight.childProjectId,
          parent.id,
          userId,
        ])) as { id: string; slug_suffix: string } | null;
        if (child) return { ok: true, projectId: child.id, slugSuffix: child.slug_suffix };
        // A trashed child comes back instead of a second one: no second booking,
        // and restoring the old one from the trash later cannot leave two.
        const restored = (await postgres.transactionQueryOne(client, RESTORE_CHILD_SQL, [
          highlight.childProjectId,
          parent.id,
          userId,
        ])) as { id: string; slug_suffix: string } | null;
        if (restored) {
          return { ok: true, projectId: restored.id, slugSuffix: restored.slug_suffix };
        }
        // A purged child: the proposal can be cut again.
      }

      if (parent.status !== 'ready') {
        return { ok: false, status: 409, error: 'Die Vorschläge sind noch nicht fertig.' };
      }
      if (await hasActiveProject(userId, parent.id)) {
        return {
          ok: false,
          status: 409,
          error: 'Ein KI-Schnitt läuft schon. Warte, bis er fertig ist, oder brich ihn ab.',
        };
      }
      const material = buildChildMaterial(parent, highlight);
      if (!material) {
        return {
          ok: false,
          status: 409,
          error: 'Dieser Vorschlag lässt sich nicht mehr schneiden.',
        };
      }

      const units = videoAiTreeUnits(highlight.end - highlight.start);
      const reservation = await reserveVideoAiTrees(userId, units);
      if (!reservation.ok) {
        return { ok: false, status: reservation.status, error: reservation.error };
      }
      booked = { units, day: reservation.day };

      const { mode: _mode, ...parentBrief } = brief.data;
      const slugSuffix = generateSlugSuffix();
      const created = (await postgres.transactionQueryOne(client, INSERT_CHILD_SQL, [
        userId,
        slugSuffix,
        highlight.titel,
        parent.locale,
        JSON.stringify({ ...parentBrief, title: highlight.titel }),
        JSON.stringify(material.inputs),
        JSON.stringify(material.analysis),
        parent.id,
        units,
        reservation.day,
      ])) as { id: string } | null;
      if (!created) throw new Error('KI-Schnitt row was not created');

      const updated = parsed.data.map((h) =>
        h.id === highlight.id ? { ...h, childProjectId: created.id } : h
      );
      await postgres.transactionQuery(client, SET_CHILD_SQL, [parent.id, JSON.stringify(updated)]);
      return { ok: true, projectId: created.id, slugSuffix };
    });
    booked = null; // committed: the trees stay booked
    return result;
  } catch (error) {
    // Rolled back: the row does not exist, so the trees go back.
    const pending = booked as { units: number; day: string } | null;
    if (pending) await getTreeBudget().release(userId, pending.units, pending.day);
    throw error;
  }
}
