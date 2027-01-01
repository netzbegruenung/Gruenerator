/**
 * The answer to "which topic?". The project itself becomes the first reel;
 * with one reel per topic every further one is a new project on the same
 * analysis. The upload was paid by its length, so they cost nothing more.
 */
import { videoAiBriefSchema, type ChooseVideoAiThemesBody } from '@gruenerator/contracts';
import { generateSlugSuffix } from '@gruenerator/shared/utils';

import { getPostgresInstance } from '../../../database/services/PostgresService.js';
import { completeBrief } from '../defaults.js';
import { type ProjectRow } from '../projectRepository.js';
import { type StoredVideoAiTheme, type StoredVideoAiThemes } from '../projectTypes.js';

export type ChooseThemesResult =
  | { ok: true; projects: { id: string; slugSuffix: string }[] }
  | { ok: false; status: 400 | 404 | 409; error: string };

type AskingRow = Pick<
  ProjectRow,
  | 'id'
  | 'slug_suffix'
  | 'title'
  | 'status'
  | 'locale'
  | 'brief'
  | 'inputs'
  | 'analysis'
  | 'themes'
  | 'versions'
>;

/** One entry per reel: its topics. */
export function reelsOf(
  list: readonly StoredVideoAiTheme[],
  body: ChooseVideoAiThemesBody
): StoredVideoAiTheme[][] | null {
  const chosen = list.filter((t) => body.themeIds.includes(t.id));
  if (chosen.length !== new Set(body.themeIds).size) return null;
  return body.together ? [chosen] : chosen.map((t) => [t]);
}

const LOCK_SQL = `SELECT id, slug_suffix, title, status, locale, brief, inputs, analysis, themes, versions
    FROM video_ai_projects
   WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL
     FOR UPDATE`;

const ANSWER_SQL = `UPDATE video_ai_projects
    SET status = 'cutting', attempts = 0, claim_at = NULL, themes = $2, title = $3, brief = $4,
        updated_at = now()
  WHERE id = $1`;

const INSERT_SQL = `INSERT INTO video_ai_projects
    (user_id, slug_suffix, title, locale, brief, inputs, analysis, status, themes)
  VALUES ($1, $2, $3, $4, $5, $6, $7, 'cutting', $8)
  RETURNING id`;

export async function chooseThemes(
  userId: string,
  projectId: string,
  body: ChooseVideoAiThemesBody
): Promise<ChooseThemesResult> {
  const postgres = getPostgresInstance();
  return postgres.transaction(async (client): Promise<ChooseThemesResult> => {
    const row = (await postgres.transactionQueryOne(client, LOCK_SQL, [
      projectId,
      userId,
    ])) as AskingRow | null;
    if (!row) return { ok: false, status: 404, error: 'KI-Schnitt nicht gefunden.' };
    if (row.status !== 'ready' || !row.themes || row.themes.chosen || row.versions.length > 0) {
      return { ok: false, status: 409, error: 'Diese Frage ist schon beantwortet.' };
    }
    const { list } = row.themes;
    const reels = reelsOf(list, body);
    if (!reels) return { ok: false, status: 400, error: 'Dieses Thema gibt es nicht.' };

    const brief = videoAiBriefSchema.parse(row.brief);
    const fileName = completeBrief(row.inputs).title;
    const plan = (reel: StoredVideoAiTheme[], paidBy: string | null) => {
      const themes: StoredVideoAiThemes = {
        list,
        chosen: reel.map((t) => t.id),
        ...(paidBy ? { paidBy } : {}),
      };
      // What the person wrote is about one of the topics; it would bend the others.
      const topic =
        brief.topic && list.some((t) => t.matchesBrief) && !reel.some((t) => t.matchesBrief)
          ? null
          : (brief.topic ?? null);
      return { title: reel[0].title, themes, brief: { ...brief, topic } };
    };

    const first = plan(reels[0], null);
    await postgres.transactionQuery(client, ANSWER_SQL, [
      row.id,
      JSON.stringify(first.themes),
      // A name the person gave stays.
      row.title === fileName ? first.title : row.title,
      JSON.stringify(first.brief),
    ]);
    const projects = [{ id: row.id, slugSuffix: row.slug_suffix }];
    for (const reel of reels.slice(1)) {
      const next = plan(reel, row.id);
      const slugSuffix = generateSlugSuffix();
      const created = (await postgres.transactionQueryOne(client, INSERT_SQL, [
        userId,
        slugSuffix,
        next.title,
        row.locale,
        JSON.stringify(next.brief),
        JSON.stringify(row.inputs),
        JSON.stringify(row.analysis),
        JSON.stringify(next.themes),
      ])) as { id: string } | null;
      if (!created) throw new Error('KI-Schnitt row was not created');
      projects.push({ id: created.id, slugSuffix });
    }
    return { ok: true, projects };
  });
}
