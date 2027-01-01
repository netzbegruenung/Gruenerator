import {
  GRUENERATOR_TEMPLATE_TYPE,
  grueneratorBlueprintSchema,
  type CanvasListItem,
  type UserTemplate,
} from '@gruenerator/contracts';
import { ApiError, getContractsClient } from '@gruenerator/shared/api';

import type { EigeneVorlage, VorlagePage } from '@gruenerator/canvas-editor';

const newestFirst = (a: string, b: string) => Date.parse(b) - Date.parse(a);

/** How many recent designs the tab's „Meine" offers; older ones stay in the Mediathek. */
export const RECENT_DESIGNS = 12;

/** Every page of a canvas with its template, ready to go into the open design. */
export async function loadCanvasPages(canvasId: string): Promise<VorlagePage[]> {
  const result = await getContractsClient().canvas.getState({
    params: { id: canvasId },
    query: { pages: 'defs' },
  });
  if (result.status !== 200) {
    throw new ApiError(result.status, `Failed to load canvas pages (HTTP ${result.status})`);
  }
  const pages = result.body.pageDefs ?? [];
  if (pages.length === 0) throw new Error('canvas has no pages');
  return pages.map(({ configId, state }) => ({ configId, state }));
}

/**
 * The viewer's own designs for the editor's „Meine": the Grünerator-Vorlagen
 * they saved, then their recent designs — newest first, without the design
 * that is open (`openCanvasId`) and without the frozen copies their Vorlagen
 * point to, which would otherwise stand there twice.
 */
export function eigeneVorlagen(
  templates: readonly UserTemplate[],
  canvases: readonly CanvasListItem[],
  { userId, openCanvasId }: { userId: string | null; openCanvasId: string | null }
): EigeneVorlage[] {
  const vorlagen: EigeneVorlage[] = [];
  const snapshotIds = new Set<string>();
  for (const template of templates) {
    if (template.template_type !== GRUENERATOR_TEMPLATE_TYPE) continue;
    const blueprint = grueneratorBlueprintSchema.safeParse(template.content_data);
    if (!blueprint.success) continue;
    const { canvasId, format } = blueprint.data;
    snapshotIds.add(canvasId);
    vorlagen.push({
      id: template.id,
      kind: 'vorlage',
      titel: template.title,
      format,
      thumb: template.preview_image_url,
      updatedAt: template.updated_at,
      compose: () => loadCanvasPages(canvasId),
    });
  }

  const designs = [...canvases]
    .filter((c) => c.created_by === userId && c.id !== openCanvasId && !snapshotIds.has(c.id))
    .sort((a, b) => newestFirst(a.updated_at, b.updated_at))
    .slice(0, RECENT_DESIGNS)
    .map((c): EigeneVorlage => ({
      id: c.id,
      kind: 'design',
      titel: c.title,
      format: c.format,
      thumb: c.thumbnail_url,
      updatedAt: c.updated_at,
      compose: () => loadCanvasPages(c.id),
    }));

  return [...vorlagen.sort((a, b) => newestFirst(a.updatedAt, b.updatedAt)), ...designs];
}

/** Loads both lists fresh: a Vorlage saved a moment ago belongs in „Meine". */
export async function fetchEigeneVorlagen(options: {
  userId: string | null;
  openCanvasId: string | null;
}): Promise<EigeneVorlage[]> {
  const client = getContractsClient();
  const [templates, canvases] = await Promise.all([
    client.userTemplates.list({ query: { template_type: GRUENERATOR_TEMPLATE_TYPE } }),
    client.canvas.list(),
  ]);
  if (templates.status !== 200) {
    throw new ApiError(templates.status, `Failed to list templates (HTTP ${templates.status})`);
  }
  if (canvases.status !== 200) {
    throw new ApiError(canvases.status, `Failed to list canvases (HTTP ${canvases.status})`);
  }
  return eigeneVorlagen(templates.body.data, canvases.body, options);
}
