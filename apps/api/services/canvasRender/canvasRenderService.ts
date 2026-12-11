/**
 * Server-PNGs von Sharepics und Canvas-Dokumenten: die eine Tür.
 *
 * Gezeichnet wird nicht hier, sondern vom Dienst `services/canvas-render`,
 * der die Render-Seite der Web-App (`/render-host`) in einem Chromium fährt —
 * derselbe Code wie jede Chat-Karte und jeder Editor-Export, damit eine
 * gemailte Grafik genau die ist, die die Person gesehen hat (#6482). Einen
 * zweiten Renderer in Node gibt es bewusst nicht: ggraphic zeichnet nur über
 * Konva im DOM, und jede Annäherung driftet vom Bild im Chat weg.
 *
 * Wer ein Bild braucht, ruft `renderCreatorSharepic` (Entwurf aus Chat oder
 * Friend) oder `renderCanvasDocument` (gespeichertes Canvas, mit Zugriffsprüfung).
 * Ein Ausfall ist ein Fehler, nie eine leere Liste: der Aufrufer entscheidet,
 * ob er ohne Bild weitermacht.
 */

import {
  canvasRenderPageResultSchema,
  type CanvasRenderJob,
  type CanvasRenderRequest,
  type SharepicChatProps,
} from '@gruenerator/contracts';

import { env } from '../../config/env.js';
import { createLogger } from '../../utils/logger.js';
import { getCanvas } from '../canvas/canvasRepository.js';
import { getCurrentCanvasState, getCurrentDeckState } from '../canvas/canvasStateService.js';

import { signRenderAssetToken } from './assetToken.js';

const log = createLogger('canvasRender');

/** Generous: a cold page loads the editor chunk and every photo of a deck once. */
const RENDER_TIMEOUT_MS = 90_000;

/** Kein Dienst konfiguriert oder erreichbar. */
export class CanvasRenderUnavailableError extends Error {
  override name = 'CanvasRenderUnavailableError';
}

/** Der Dienst hat geantwortet, aber kein Bild geliefert (fehlendes Foto, Schrift, kaputter Auftrag). */
export class CanvasRenderFailedError extends Error {
  override name = 'CanvasRenderFailedError';
}

export function isCanvasRenderConfigured(): boolean {
  return Boolean(env.CANVAS_RENDER_URL && env.CANVAS_RENDER_TOKEN && signRenderAssetToken('probe'));
}

async function render(job: CanvasRenderJob, userId: string): Promise<Buffer[]> {
  const baseUrl = env.CANVAS_RENDER_URL;
  const token = env.CANVAS_RENDER_TOKEN;
  const assetToken = signRenderAssetToken(userId);
  if (!baseUrl || !token || !assetToken) {
    throw new CanvasRenderUnavailableError('canvas render service is not configured');
  }

  const body: CanvasRenderRequest = { job, assetToken };
  let response: Response;
  try {
    response = await fetch(new URL('/render', baseUrl), {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-internal-token': token },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(RENDER_TIMEOUT_MS),
    });
  } catch (err) {
    throw new CanvasRenderUnavailableError(
      `canvas render service unreachable: ${(err as Error).message}`
    );
  }
  if (response.status === 503 || response.status === 502) {
    throw new CanvasRenderUnavailableError(`canvas render service not ready (${response.status})`);
  }
  if (response.status === 413) {
    throw new CanvasRenderFailedError('render job too large for the canvas render service');
  }
  const parsed = canvasRenderPageResultSchema.safeParse(await response.json().catch(() => null));
  if (!parsed.success) {
    throw new CanvasRenderFailedError(`canvas render service answered ${response.status}`);
  }
  if ('error' in parsed.data) {
    log.warn('[canvasRender] job %s failed: %s', job.kind, parsed.data.error);
    throw new CanvasRenderFailedError(parsed.data.error);
  }
  return parsed.data.images.map((dataUrl) =>
    Buffer.from(dataUrl.slice(dataUrl.indexOf(',') + 1), 'base64')
  );
}

/** Jede Folie eines Creator-Entwurfs als PNG, in Folienreihenfolge. */
export function renderCreatorSharepic(props: SharepicChatProps, userId: string): Promise<Buffer[]> {
  return render({ kind: 'creator', props }, userId);
}

/**
 * Jede Seite eines gespeicherten Canvas als PNG. Null, wenn es das Canvas nicht
 * gibt oder die Person es nicht lesen darf. Die Lesefehler des Zustands
 * (`CanvasLiveStateUnavailableError`, `CanvasDocumentNewerReadError`) reichen durch.
 */
export async function renderCanvasDocument(
  canvasId: string,
  userId: string
): Promise<Buffer[] | null> {
  const result = await getCanvas(canvasId, userId);
  if (result.kind !== 'ok') return null;
  const { canvas } = result;

  const deck = await getCurrentDeckState(canvasId);
  const pages =
    deck.pages.length > 0
      ? deck.pages
      : // A flat canvas (never paged) is one page of its own template.
        [
          {
            id: canvasId,
            configId: canvas.template_type,
            state: (await getCurrentCanvasState(canvasId)).state,
          },
        ];
  return render({ kind: 'pages', pages, formatId: canvas.format || null }, userId);
}
