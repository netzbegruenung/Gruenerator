/**
 * Entry of the MCP sharepic widget (Vite input `mcp-sharepic`).
 *
 * Loaded by the `ui://gruenerator/sharepic.html` shell that
 * `apps/api/routes/mcp-server/sharepicApp.ts` serves, inside the sandbox iframe
 * of an MCP host (claude.ai, ChatGPT). Root-relative URLs in this bundle
 * (fonts, emoji, illustrations) must load from the web origin, which answers
 * the sandbox with CORS; claude.ai drops the shell's `<base href>`, so
 * `installAppBase` (`appBase.ts`) points them there before anything loads.
 *
 * Vite builds apps with `preserveEntrySignatures: false`, so an entry's exports
 * may be dropped — the widget hands itself over on `globalThis` instead.
 */
import '../features/image-studio/canvasHost';
import { applySharepicPatch } from '@gruenerator/canvas-editor/composer';
import {
  brandFontUrl,
  sharepicReviewResponseSchema,
  type SharepicReviewResponse,
} from '@gruenerator/contracts';
import { App } from '@modelcontextprotocol/ext-apps/app-with-deps';
import { z } from 'zod';

import { brandFontFaceCss } from '../assets/styles/common/brandFonts';
import typographyCss from '../assets/styles/common/typography.css?inline';
import { chatMintBody } from '../features/image-studio/freitext/chatMintBody';
import { composeCreatorSharepic } from '../features/image-studio/freitext/composeForRender';
import { contactSheet, renderPreviews } from '../features/image-studio/freitext/creatorRender';

import { APP_ORIGIN, installAppBase } from './appBase';
import { loadFontFaces } from './fontFaces';
import {
  runWidgetDraft,
  widgetDraftSchema,
  widgetFreehandSchema,
  type WidgetFreehand,
  type WidgetResult,
} from './widgetFlow';

/** Review and save carry an image; the vision review alone can take half a minute. */
const TOOL_TIMEOUT_MS = 120_000;
const savedSchema = z.object({ canvasId: z.string(), studioUrl: z.string() });
const picturesSchema = z.object({ bilder: z.array(z.url()).min(1) });
const mediaSavedSchema = z.object({ mediathekUrl: z.string() });
/** Enough for the review to read text and for a gallery card. */
const IMAGE_MAX_WIDTH = 1080;

/**
 * The brand faces and the app's own, as bytes (see `fontFaces.ts`): only the
 * faces, the app's global typography must not restyle the host's card.
 */
function loadFonts(): Promise<void> {
  const apiBase = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '/api';
  const brand = brandFontFaceCss((file) => brandFontUrl(apiBase, file));
  return loadFontFaces(`${brand}\n${typographyCss}`, APP_ORIGIN);
}

async function toJpeg(dataUrl: string, maxWidth = IMAGE_MAX_WIDTH): Promise<string> {
  const image = new Image();
  image.src = dataUrl;
  await image.decode();
  const scale = Math.min(1, maxWidth / image.naturalWidth);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(image.naturalWidth * scale);
  canvas.height = Math.round(image.naturalHeight * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) return dataUrl;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.85);
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<HTMLElementTagNameMap[K]> = {},
  children: (Node | string)[] = []
): HTMLElementTagNameMap[K] {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

const STYLE = `
  .gw { display: grid; gap: 12px; }
  .gw-slides { display: flex; gap: 8px; overflow-x: auto; }
  .gw-slides img { width: min(100%, 360px); flex: 0 0 auto; border-radius: 8px; box-shadow: 0 1px 4px rgb(0 0 0 / .15); }
  .gw-actions { display: flex; gap: 8px; flex-wrap: wrap; }
  .gw button { font: inherit; padding: 8px 14px; border-radius: 8px; border: 0; cursor: pointer; background: #005538; color: #fff; }
  .gw button:disabled { opacity: .6; cursor: default; }
  .gw button:focus-visible { outline: 2px solid #008939; outline-offset: 2px; }
  .gw-note { margin: 0; color: var(--color-text-secondary, #555); }
  .gw-error { margin: 0; color: var(--color-text-danger, #b00020); }
`;

async function mount(root: HTMLElement): Promise<void> {
  installAppBase();
  // Started now, awaited before the first render: a capture before the faces
  // are in bakes the fallback into the image.
  const fontsReady = loadFonts();
  document.head.appendChild(el('style', { textContent: STYLE }));
  const status = el('p', { className: 'gw-note' }, ['Sharepic wird gezeichnet …']);
  status.setAttribute('role', 'status');
  const view = el('div', { className: 'gw' }, [status]);
  root.replaceChildren(view);

  const app = new App({ name: 'Grünerator Sharepic', version: '1.0.0' }, {}, { autoResize: true });

  const fail = (message: string) => {
    const error = el('p', { className: 'gw-error' }, [message]);
    error.setAttribute('role', 'alert');
    view.replaceChildren(error);
  };

  const callTool = async (name: string, args: Record<string, unknown>) => {
    const res = await app.callServerTool({ name, arguments: args }, { timeout: TOOL_TIMEOUT_MS });
    if (res.isError) {
      const first = res.content?.[0];
      throw new Error(first && first.type === 'text' ? first.text : name);
    }
    return res.structuredContent ?? null;
  };

  const review = async (
    spec: unknown,
    brief: string,
    previews: string[]
  ): Promise<SharepicReviewResponse | null> => {
    status.textContent = 'Wird geprüft …';
    const sheet = await contactSheet(previews).catch(() => null);
    if (!sheet) return null;
    const image = await toJpeg(sheet, 1600);
    const result = await callTool('sharepic_review', { spec, brief, image }).catch(() => null);
    const parsed = sharepicReviewResponseSchema.safeParse(result);
    return parsed.success ? parsed.data : null;
  };

  const gallery = (images: string[]) =>
    el(
      'div',
      { className: 'gw-slides' },
      images.map((src, i) =>
        el('img', {
          src,
          alt:
            images.length === 1
              ? 'Das entworfene Sharepic'
              : `Sharepic, Bild ${i + 1} von ${images.length}`,
        })
      )
    );

  /** A free sharepic arrives drawn; it is saved as pictures, not as a design. */
  const showFreehand = async (draft: WidgetFreehand) => {
    const loaded = picturesSchema.safeParse(
      await callTool('sharepic_bild', { entwurf: draft.entwurf })
    );
    if (!loaded.success) throw new Error('Keine Bilder');
    const save = el('button', { type: 'button', textContent: 'In der Mediathek speichern' });
    const note = el('p', { className: 'gw-note' }, [
      'Frei gestaltet: Gespeichert wird es als Bild in deiner Mediathek, nicht als bearbeitbares Design.',
    ]);
    note.setAttribute('role', 'status');
    let mediathekUrl: string | null = null;
    save.addEventListener('click', () => {
      if (mediathekUrl) {
        void app.openLink({ url: mediathekUrl });
        return;
      }
      save.disabled = true;
      note.textContent = 'Wird gespeichert …';
      void (async () => {
        try {
          const saved = mediaSavedSchema.safeParse(
            await callTool('sharepic_bild_speichern', { entwurf: draft.entwurf })
          );
          if (!saved.success) throw new Error('Keine Antwort');
          mediathekUrl = saved.data.mediathekUrl;
          save.textContent = 'Mediathek öffnen';
          note.textContent = 'In der Mediathek gespeichert.';
        } catch (err) {
          note.textContent = `Speichern fehlgeschlagen: ${(err as Error).message}`;
        } finally {
          save.disabled = false;
        }
      })();
    });
    const slides = gallery(loaded.data.bilder);
    for (const img of slides.querySelectorAll('img')) {
      img.addEventListener('error', () => fail('Das Sharepic konnte nicht geladen werden.'));
    }
    view.replaceChildren(slides, el('div', { className: 'gw-actions' }, [save]), note);
  };

  const show = (result: WidgetResult) => {
    const slides = gallery(result.previews);
    const save = el('button', { type: 'button', textContent: 'Speichern und im Workplace öffnen' });
    const note = el('p', { className: 'gw-note' }, [
      'Gespeichert wird es als Design in deinem Grünerator-Konto.',
    ]);
    note.setAttribute('role', 'status');
    let studioUrl: string | null = null;
    save.addEventListener('click', () => {
      if (studioUrl) {
        void app.openLink({ url: studioUrl });
        return;
      }
      save.disabled = true;
      note.textContent = 'Wird gespeichert …';
      void (async () => {
        try {
          const thumbnail = await toJpeg(result.previews[0]!);
          const saved = await callTool('sharepic_save', { ...result.mintBody, thumbnail });
          const parsed = savedSchema.safeParse(saved);
          if (!parsed.success) throw new Error('Keine Antwort');
          studioUrl = parsed.data.studioUrl;
          save.textContent = 'Im Studio öffnen';
          note.textContent = 'Gespeichert.';
          void app.openLink({ url: studioUrl });
        } catch (err) {
          note.textContent = `Speichern fehlgeschlagen: ${(err as Error).message}`;
        } finally {
          save.disabled = false;
        }
      })();
    });
    view.replaceChildren(slides, el('div', { className: 'gw-actions' }, [save]), note);
  };

  app.ontoolresult = (params) => {
    const free = widgetFreehandSchema.safeParse(params.structuredContent);
    if (free.success) {
      void showFreehand(free.data).catch((err: unknown) => {
        console.error('[gruenerator] free sharepic widget', err);
        fail('Das Sharepic konnte nicht geladen werden.');
      });
      return;
    }
    const draft = widgetDraftSchema.safeParse(params.structuredContent);
    if (!draft.success) {
      fail(
        params.isError
          ? 'Das Sharepic konnte nicht entworfen werden.'
          : 'Unerwartete Antwort vom Grünerator.'
      );
      return;
    }
    void fontsReady
      .then(() =>
        runWidgetDraft(draft.data, {
          compose: composeCreatorSharepic,
          render: renderPreviews,
          review,
          applyPatch: (spec, patch) => applySharepicPatch(spec, patch).spec,
          mint: async (spec, attributions) => {
            const body = await chatMintBody({
              canvasType: 'freeform',
              initialProps: { creatorSpec: spec, attributions },
            });
            return {
              canvasType: body.canvasType,
              initialProps: body.initialProps,
              format: body.format ?? null,
              title: body.title ?? null,
            };
          },
        })
      )
      .then((result) => {
        if (result) show(result);
        else fail('Das Sharepic konnte nicht gezeichnet werden.');
      })
      .catch((err: unknown) => {
        console.error('[gruenerator] sharepic widget', err);
        fail('Das Sharepic konnte nicht gezeichnet werden.');
      });
  };

  await app.connect();
}

declare global {
  var GrueneratorSharepicWidget: { mount: typeof mount } | undefined;
}
globalThis.GrueneratorSharepicWidget = { mount };
