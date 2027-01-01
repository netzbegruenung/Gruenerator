/**
 * renderSharepicToImage — Offscreen canvas rendering for sharepic previews
 *
 * Mounts a StandaloneCanvas in a hidden container, waits for Konva to render,
 * captures the canvas as a data URL, and cleans up.
 *
 * Two things make this expensive enough to need a queue. Every call mounts a
 * whole React root with a full Konva stage, and a chat thread asks for many at
 * once: the hero card and each variant chip render independently, so one
 * sharepic answer alone is four calls. And the capture is a PNG encode of the
 * entire canvas — at the export default of `pixelRatio: 2` a 1200px template
 * encodes 2400x3000 pixels, which is what both a 420px hero and a 96px chip
 * used to get.
 *
 * So: renders run one at a time, identical requests share one render, and the
 * preview is captured at preview size. Full resolution stays with the paths
 * that actually need it (download, studio, gallery thumbnails).
 */

import {
  sharepicChatPropsSchema,
  SHAREPIC_SOURCE_KEY,
  shareCanvasPreviewUrl,
  sharepicFormatSchema,
  type SharepicChatProps,
} from '@gruenerator/contracts';
import * as Sentry from '@sentry/react';
import { createElement } from 'react';
import { createRoot } from 'react-dom/client';

import { composeCreatorSharepic, sharepicPhotoSrc } from './freitext/composeForRender';
import { markAiExport } from './markAiExport';
import { createSerialQueue } from './serialRenderQueue';
import { webCanvasImageUrls } from './webCanvasImageUrls';

import type { CanvasConfigId, CanvasImageUrlService } from '@gruenerator/canvas-editor';
import type { Root } from 'react-dom/client';

/**
 * Capture scale for chat previews, as a factor of the template's logical
 * width — `CanvasStage.toDataURL` compensates for display scaling, so the
 * output is always `logicalWidth * pixelRatio` regardless of how large the
 * offscreen stage happened to lay itself out.
 *
 * 0.7 puts a 1200px template at 840x1050: still 2x the 420px hero cap for
 * retina, and ~8x fewer pixels to encode, hold and decode than the export
 * default. The chips are the same image scaled down by CSS.
 */
const PREVIEW_PIXEL_RATIO = 0.7;

/**
 * The image tier a chat preview loads its photos at. The capture keeps 840px
 * of width, so 1200 carries every pixel it uses at about a third of the bytes
 * of the editor's 2160 tier. The capture waits for the photo, and on a slow
 * line that download is what ran it into its deadline: the sharepic came out
 * without its photo.
 */
const PREVIEW_IMAGE_WIDTH = 1200;

/**
 * The editor's image URLs, sized for a preview capture. `canvasImageSourceUrl`
 * budgets a box against `previewWidth` at its export ratio of 2; scaled by the
 * preview's own ratio, a box gets the original only when the capture really
 * needs more than 1200px of it (a photo zoomed far into its frame).
 */
const previewImageUrls: CanvasImageUrlService = {
  ...webCanvasImageUrls,
  previewWidth: Math.floor((PREVIEW_IMAGE_WIDTH * 2) / PREVIEW_PIXEL_RATIO),
  previewUrl: (url) => shareCanvasPreviewUrl(url, PREVIEW_IMAGE_WIDTH) ?? url,
};

/**
 * Export scale, and the default: every path whose pixels outlive the view that
 * asked for them — download, the mobile share sheet, gallery thumbnails,
 * template previews. Matches `captureStageImage`'s default, so a caller that
 * passes no options gets exactly what it got before previews had a size.
 */
const FULL_PIXEL_RATIO = 2;

/**
 * The app's scale: its card shows, shares and saves this picture, so 1080px
 * wide — Instagram's own size. Not `'full'`: the app renders in a hidden
 * Android WebView, and there a capture at 1.5x or more comes back without the
 * photo (measured 23.10.2026 on the emulator: 1x and below keep it, 1.5x and
 * 2x are transparent where the photo was; Chrome on the same device keeps it
 * at 2x). A quarter of the pixels also means a quarter to encode and to carry
 * over the bridge.
 */
const APP_PIXEL_RATIO = 1;

type RenderQuality = 'preview' | 'app' | 'full';

const PIXEL_RATIO: Record<RenderQuality, number> = {
  preview: PREVIEW_PIXEL_RATIO,
  app: APP_PIXEL_RATIO,
  full: FULL_PIXEL_RATIO,
};

/**
 * Longest wait for the editor module and the icon sets before a render gives
 * up — a guard against a load that never settles, not a performance budget.
 *
 * The import is ~140 chunks (~830 KB gzipped, measured on prod 16.11.2026),
 * and on a slow connection the first load of a session took longer than ten
 * seconds. A chat card then showed its error and never asked again, while the
 * import went on loading in the background (GRUENERATOR-M9). The chat and the
 * download wait as long as the preview waits for its photo. The app's render
 * page keeps ten seconds: with the fonts and the capture's own ten it stays
 * inside the app's 30 s per attempt, and the app retries.
 */
const PREPARE_TIMEOUT_MS: Record<RenderQuality, number> = {
  preview: 30_000,
  app: 10_000,
  full: 30_000,
};

/**
 * How long a capture waits for the canvas images before it takes what it has.
 *
 * A chat card waits longest. The first load of a live Unsplash photo goes
 * through the API, which asks Unsplash for the record and redirects, and on a
 * busy machine that took longer than ten seconds. The card then captured the
 * template without its photo, cached that per version and never rendered it
 * again; only a reload showed the photo (#5255). Waiting costs the card a
 * longer placeholder, nothing else. The app's render page keeps ten seconds:
 * its attempts have 30 s (see `PREPARE_TIMEOUT_MS`).
 *
 * 20 s since the preview loads its photo at 1200px and its tone sample at
 * 200px instead of the original: the slow first load #5255 measured was the
 * full-size photo. Lower it only with that capture-and-cache trap in mind — a
 * capture without its photo stays that way until a reload.
 */
const CAPTURE_WAIT_MS: Record<RenderQuality, number> = {
  preview: 20_000,
  app: 10_000,
  full: 10_000,
};

interface CanvasHandle {
  toDataURL: (options?: { pixelRatio?: number; includeBackground?: boolean }) => string | undefined;
  imagesSettled?: () => boolean;
}

function cleanup(root: Root | null, container: HTMLDivElement | null) {
  try {
    root?.unmount();
  } catch {
    /* already unmounted */
  }
  container?.remove();
}

function runRender(
  canvasType: string,
  initialProps: Record<string, unknown>,
  quality: RenderQuality,
  formatId: string | null,
  transparent: boolean,
  strict: boolean
): Promise<string | null> {
  const pixelRatio = PIXEL_RATIO[quality];
  const prepare = async () => {
    const editor = await import('@gruenerator/canvas-editor');
    // The page's icons resolve from their sets; load them before the first
    // paint, or the capture can beat the re-render that adds them.
    const iconStates = initialProps.iconStates as Record<string, { iconId?: string }> | undefined;
    await editor.loadIconSetsFor(
      Object.keys(iconStates ?? {}).map((id) => editor.catalogIconId(id, iconStates))
    );
    return editor;
  };

  return new Promise<string | null>((resolve) => {
    void (async () => {
      // A throw here used to vanish into the `void` with `resolve` never
      // called: the render stayed open for good, an identical retry joined it,
      // and the app's render page (one request at a time) waited behind it —
      // two timeouts and no preview. A load that never settles does the same,
      // hence the deadline. The cause goes to GlitchTip, the render ends.
      let deadline: ReturnType<typeof setTimeout> | undefined;
      const prepareTimeoutMs = PREPARE_TIMEOUT_MS[quality];
      const stalled = new Promise<never>((_, reject) => {
        deadline = setTimeout(
          () => reject(new Error(`canvas editor not ready after ${prepareTimeoutMs} ms`)),
          prepareTimeoutMs
        );
      });
      const editor = await Promise.race([prepare(), stalled])
        .catch((error: unknown) => {
          Sentry.captureException(error, { tags: { sharepicRender: 'prepare' } });
          return null;
        })
        .finally(() => clearTimeout(deadline));
      if (!editor) {
        resolve(null);
        return;
      }
      const { CanvasEditorProvider, StandaloneCanvas, ensureFontsReady } = editor;

      const container = document.createElement('div');
      container.style.cssText =
        'position:fixed;left:-9999px;top:-9999px;width:1200px;height:1500px;';
      document.body.appendChild(container);

      let root: Root | null = null;
      let resolved = false;
      let canvasRef: CanvasHandle | null = null;

      root = createRoot(container);
      root.render(
        // A root of its own inherits no context: the editor's image URLs come along.
        createElement(
          CanvasEditorProvider,
          {
            services: {
              imageUrls: quality === 'preview' ? previewImageUrls : webCanvasImageUrls,
            },
          },
          createElement(StandaloneCanvas, {
            configId: canvasType as CanvasConfigId,
            ...(formatId ? { formatId } : {}),
            initialProps,
            // Nothing here is ever clicked, dragged or saved. `preview` drops the
            // editor machinery that would otherwise run in a hidden div: gallery
            // auto-save (network writes plus its own pixelRatio-2 capture every
            // 1500ms), keyboard/undo listeners, and Konva's hit graph.
            preview: true,
            // The capture's own scale: a tinted photo's look bitmap is cached at
            // this ratio, not at the offscreen stage's display scale, which
            // settles only after the first effects (#5597).
            previewCaptureRatio: pixelRatio,
            canvasRef: (ref: CanvasHandle | null) => {
              canvasRef = ref;
            },
          })
        )
      );

      // Awaited once, not once per poll: a capture that beats the brand
      // @font-face loads bakes in the fallback face. It is idempotent, but the
      // old code paid for it on every 100ms tick of every concurrent render.
      await ensureFontsReady();

      // Poll for canvas readiness instead of blind timeout. The ceiling is
      // generous because a stock background is a multi-MB JPEG, and a capture
      // taken before it arrives is the template without its photo.
      const maxWaitMs = CAPTURE_WAIT_MS[quality];
      const pollIntervalMs = 100;
      const startTime = Date.now();

      const finish = (dataUrl: string | null) => {
        clearInterval(pollTimer);
        clearTimeout(safetyTimer);
        resolved = true;
        cleanup(root, container);
        resolve(dataUrl);
      };

      const pollTimer = setInterval(() => {
        if (resolved) return;

        if (!canvasRef || Date.now() - startTime < 500) return;

        // Past the deadline, capture whatever has loaded: a preview without
        // its photo still beats no preview.
        const deadline = Date.now() - startTime > maxWaitMs;
        const settled = canvasRef.imagesSettled?.() !== false;
        if (!deadline && !settled) return;
        // A strict caller mails or stores the picture without anyone looking at
        // it first; a sharepic without its photo is a failure there, not a fallback.
        if (strict && !settled) {
          finish(null);
          return;
        }

        try {
          const dataUrl = canvasRef.toDataURL(
            transparent ? { pixelRatio, includeBackground: false } : { pixelRatio }
          );
          if (dataUrl && dataUrl.length > 100) finish(dataUrl);
          else if (deadline) finish(null);
        } catch {
          // Canvas not ready yet, keep polling
          if (deadline) finish(null);
        }
      }, pollIntervalMs);

      // Safety timeout
      const safetyTimer = setTimeout(() => {
        if (!resolved) finish(null);
      }, maxWaitMs + 500);
    })();
  });
}

const queue = createSerialQueue<string | null>();

function keyFor(
  canvasType: string,
  initialProps: Record<string, unknown>,
  quality: string,
  formatId: string | null,
  transparent: boolean,
  strict: boolean
): string {
  try {
    return `${quality}:${formatId}:${transparent}:${strict}:${canvasType}:${JSON.stringify(initialProps)}`;
  } catch {
    // Circular or otherwise unserialisable props: use a key that can never
    // match, so the render still happens — it just does not dedupe.
    return `${quality}:${canvasType}:${Math.random()}`;
  }
}

/**
 * Renders one sharepic, or resolves null when it cannot be produced.
 *
 * Never rejects: a missing preview is a state the cards already draw, not an
 * exception every call site would have to catch.
 *
 * `quality` defaults to `'full'` because most callers persist or hand out what
 * they get back, and a silent downscale there is invisible until someone opens
 * the file. Only the chat cards ask for `'preview'`, and they display it at
 * 420px and throw it away; the app's render page asks for `'app'`.
 */
/**
 * Why a creator sharepic produced no picture before anything was drawn.
 *
 * These paths answer in milliseconds, and the app's render page passes on only
 * "capture returned no image": one iPhone reported that 62 times (GlitchTip
 * #705, 14.12.2026) and nothing said which step refused. Only the step and the
 * schema paths go out, never the sharepic's words.
 */
function reportCreatorFailure(
  stage: 'props' | 'slide' | 'compose',
  extra: Record<string, unknown>,
  error?: unknown
): void {
  const context = { tags: { sharepicRender: `creator-${stage}` }, extra };
  if (error === undefined) Sentry.captureMessage(`sharepic creator ${stage} failed`, context);
  else Sentry.captureException(error, context);
}

async function renderCreatorSlide(
  props: SharepicChatProps,
  quality: RenderQuality
): Promise<string | null> {
  try {
    const composed = await composeCreatorSharepic(
      props.creatorSpec,
      props.attributions,
      sharepicPhotoSrc(props.photos ?? [])
    );
    const slide = composed.slides[props.slide ?? 0];
    if (!slide) {
      reportCreatorFailure('slide', {
        slide: props.slide ?? 0,
        composedSlides: composed.slides.length,
        specSlides: props.creatorSpec.slides.length,
      });
      return null;
    }
    return await renderSharepicToImage(composed.templateType, slide, {
      quality,
      formatId: composed.format,
    });
  } catch (error: unknown) {
    reportCreatorFailure('compose', { specSlides: props.creatorSpec.slides.length }, error);
    return null;
  }
}

let preloading: Promise<void> | null = null;

/**
 * Loads what the first render of a session waits for — the canvas editor
 * chunk and the brand fonts — while the sharepic is still being drafted.
 * Idempotent; a failed load is forgotten so the next turn tries again, and the
 * render itself loads both regardless.
 */
export function preloadSharepicRenderer(): Promise<void> {
  preloading ??= import('@gruenerator/canvas-editor')
    .then((editor) => editor.ensureFontsReady())
    .catch(() => {
      preloading = null;
    });
  return preloading;
}

/**
 * The size of a creator page as its stored state carries it. A minted sharepic
 * is rendered from that state, which has no `creatorSpec` to read the format
 * from: without this a 1:1 or 9:16 design came back as 4:5.
 */
function storedSize(state: Record<string, unknown>): string | null {
  const source = state[SHAREPIC_SOURCE_KEY] as { slide?: { format?: unknown } } | undefined;
  const format = sharepicFormatSchema.safeParse(source?.slide?.format);
  return format.success ? format.data : null;
}

export function renderSharepicToImage(
  canvasType: string,
  initialProps: Record<string, unknown>,
  options?: {
    quality?: RenderQuality;
    formatId?: string;
    /** Without the page background, e.g. the preview of a sticker Vorlage. */
    transparent?: boolean;
    /** Resolve null instead of capturing a page whose images did not all load. */
    strict?: boolean;
  }
): Promise<string | null> {
  const quality = options?.quality ?? 'full';
  const transparent = options?.transparent ?? false;
  const strict = options?.strict ?? false;
  if ('creatorSpec' in initialProps) {
    const parsed = sharepicChatPropsSchema.safeParse(initialProps);
    if (!parsed.success) {
      reportCreatorFailure('props', {
        issues: parsed.error.issues.slice(0, 10).map((issue) => ({
          path: issue.path.join('.'),
          code: issue.code,
        })),
      });
      return Promise.resolve(null);
    }
    return renderCreatorSlide(parsed.data, quality);
  }
  const formatId = options?.formatId ?? storedSize(initialProps);
  const rendered = queue.run(
    keyFor(canvasType, initialProps, quality, formatId, transparent, strict),
    () => runRender(canvasType, initialProps, quality, formatId, transparent, strict)
  );
  // A preview is only looked at; the other two are handed out as files.
  if (quality === 'preview') return rendered;
  return rendered.then((dataUrl) => dataUrl && markAiExport(dataUrl, { state: initialProps }));
}
