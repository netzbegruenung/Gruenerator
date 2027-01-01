/**
 * "Teilen": the person's own post texts and cover for a video, while it is
 * still being written or after.
 */
import { type UpdateVideoAiRenderBody, type VideoAiRenderDto } from '@gruenerator/contracts';

import { getPostgresInstance } from '../../../database/services/PostgresService.js';
import {
  loadOwnProjectRow,
  RENDER_COLUMNS,
  type RenderRow,
  toRenderDto,
} from '../projectRepository.js';

import { defaultDeps, replaceCover } from './renderWorker.js';

const NOT_FOUND = { ok: false, status: 404, error: 'Dieses Video gibt es nicht (mehr).' } as const;

export async function loadOwnRender(
  projectId: string,
  renderId: string,
  userId: string
): Promise<RenderRow | null> {
  const rows = await getPostgresInstance().query<RenderRow>(
    `SELECT ${RENDER_COLUMNS} FROM video_ai_renders
      WHERE id = $1 AND project_id = $2 AND user_id = $3 AND deleted_at IS NULL`,
    [renderId, projectId, userId]
  );
  return rows[0] ?? null;
}

export async function updateRender(
  projectId: string,
  renderId: string,
  userId: string,
  body: UpdateVideoAiRenderBody
): Promise<
  { ok: true; render: VideoAiRenderDto } | { ok: false; status: 404 | 409; error: string }
> {
  const db = getPostgresInstance();
  const project = await loadOwnProjectRow(projectId, userId);
  const render = project && (await loadOwnRender(project.id, renderId, userId));
  if (!render) return NOT_FOUND;

  if (body.postTexts) {
    await db.query(
      `UPDATE video_ai_renders
          SET edited_texts = COALESCE(edited_texts, '{}'::jsonb) || $2::jsonb, updated_at = now()
        WHERE id = $1 AND deleted_at IS NULL`,
      [render.id, JSON.stringify(body.postTexts)]
    );
  }

  const unit = body.coverUnitId;
  if (unit) {
    const version = project.versions.find((v) => v.version === render.version);
    if (!version?.edl.segments.some((s) => s.unitId === unit)) {
      return { ok: false, status: 409, error: 'Dieser Satz ist nicht im Video.' };
    }
    // Still being written: the worker takes the choice when it makes the cover.
    const waiting = await db.query<{ id: string }>(
      `UPDATE video_ai_renders SET cover_unit = $2, updated_at = now()
        WHERE id = $1 AND status <> 'ready' AND deleted_at IS NULL
        RETURNING id`,
      [render.id, unit]
    );
    if (waiting.length === 0) {
      const ready = await loadOwnRender(project.id, renderId, userId);
      if (!ready) return NOT_FOUND;
      if (!(await replaceCover(ready, project, unit, defaultDeps()))) {
        return { ok: false, status: 409, error: 'Das Titelbild wird gerade schon geändert.' };
      }
    }
  }

  const row = await loadOwnRender(project.id, renderId, userId);
  return row ? { ok: true, render: toRenderDto(row) } : NOT_FOUND;
}
