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
  canvasRenderHtmlResultSchema,
  canvasRenderPageResultSchema,
  type CanvasRenderHtmlRequest,
  type CanvasRenderHtmlResult,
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
  /** Set when the service only had too many jobs and named a time to come back. */
  retryAfterMs: number | null = null;
}

/** Der Dienst hat geantwortet, aber kein Bild geliefert (fehlendes Foto, Schrift, kaputter Auftrag). */
export class CanvasRenderFailedError extends Error {
  override name = 'CanvasRenderFailedError';
}

export function isCanvasRenderConfigured(): boolean {
  return Boolean(env.CANVAS_RENDER_URL && env.CANVAS_RENDER_TOKEN && signRenderAssetToken('probe'));
}

/** One POST to the service; transport failures and "not ready" become `Unavailable`. */
async function post(path: string, body: unknown): Promise<Response> {
  const baseUrl = env.CANVAS_RENDER_URL;
  const token = env.CANVAS_RENDER_TOKEN;
  if (!baseUrl || !token) {
    throw new CanvasRenderUnavailableError('canvas render service is not configured');
  }
  let response: Response;
  try {
    response = await fetch(new URL(path, baseUrl), {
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
    const error = new CanvasRenderUnavailableError(
      `canvas render service not ready (${response.status})`
    );
    const seconds = Number(response.headers.get('retry-after'));
    if (seconds > 0) error.retryAfterMs = Math.min(seconds, 10) * 1000;
    throw error;
  }
  if (response.status === 413) {
    throw new CanvasRenderFailedError('render job too large for the canvas render service');
  }
  return response;
}

async function render(job: CanvasRenderJob, userId: string): Promise<Buffer[]> {
  const assetToken = signRenderAssetToken(userId);
  if (!assetToken) {
    throw new CanvasRenderUnavailableError('canvas render service is not configured');
  }

  const body: CanvasRenderRequest = { job, assetToken };
  const response = await post('/render', body);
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

/** Needs no person: the document is self-contained and drawn without network. */
export function isHtmlRenderConfigured(): boolean {
  return Boolean(env.CANVAS_RENDER_URL && env.CANVAS_RENDER_TOKEN);
}

/** A full queue empties within seconds, and by now a model has written the document. */
const HTML_ATTEMPTS = 4;

async function postHtml(request: CanvasRenderHtmlRequest): Promise<Response> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await post('/render-html', request);
    } catch (err) {
      const wait = err instanceof CanvasRenderUnavailableError ? err.retryAfterMs : null;
      if (wait === null || attempt === HTML_ATTEMPTS) throw err;
      await new Promise((resolve) => setTimeout(resolve, wait));
    }
  }
}

/**
 * One self-contained HTML document as PNG, with its text boxes. A service that
 * predates `/render-html` answers 404, which is `Unavailable` too.
 */
export async function renderHtmlDocument(
  request: CanvasRenderHtmlRequest
): Promise<Extract<CanvasRenderHtmlResult, { image: string }>> {
  const response = await postHtml(request);
  if (response.status === 404) {
    throw new CanvasRenderUnavailableError('canvas render service has no /render-html');
  }
  const parsed = canvasRenderHtmlResultSchema.safeParse(await response.json().catch(() => null));
  if (!parsed.success) {
    throw new CanvasRenderFailedError(`canvas render service answered ${response.status}`);
  }
  if ('error' in parsed.data) {
    log.warn('[canvasRender] html document failed: %s', parsed.data.error);
    throw new CanvasRenderFailedError(parsed.data.error);
  }
  return parsed.data;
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
