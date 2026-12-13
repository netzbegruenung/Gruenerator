/**
 * Sharepics over MCP, as an MCP Apps widget (claude.ai, ChatGPT).
 *
 * The server only drafts: `create_sharepic` returns the spec, exactly as the
 * chat does, because every renderer composes in the browser. The host renders
 * `ui://gruenerator/sharepic.html`, a small shell that loads the web build's
 * widget module (`apps/web/src/mcp-widget/`) from APP_BASE_URL. That module
 * composes and renders with the real canvas renderer, has the vision review
 * check it (`sharepic_review`), and saves canvas plus thumbnail
 * (`sharepic_save`). Both helpers are app-only: the model never sees them.
 *
 * What makes it load (measured 10.12.2026 in both hosts): the shell imports
 * the bundle from APP_BASE_URL by absolute URL, and the widget points its
 * root-relative URLs there itself (`apps/web/src/mcp-widget/appBase.ts`) —
 * claude.ai ignores the shell's `<base href>` despite `baseUriDomains`
 * (measured 11.12.2026). That origin answers the sandbox with CORS —
 * `apps/web/Dockerfile` for module, emoji and illustrations,
 * `config/mcpAppCors.ts` for fonts and signed photos.
 *
 * The `_meta.ui` keys are written by hand instead of with ext-apps'
 * `registerAppTool`; that was needed while this server ran SDK v1 and still
 * keeps the keys in one visible place.
 */

import {
  canvasTemplateTypeSchema,
  sharepicSizeSchema,
  sharepicSpecSchema,
  stripInlineMarks,
  type SharepicSpec,
} from '@gruenerator/contracts';
import { type CallToolResult, type McpServer } from '@modelcontextprotocol/server';
import * as Sentry from '@sentry/node';
import { z } from 'zod';

import { APP_BASE_URL } from '../../config/mcpServer.js';
import { requestedBrand } from '../../services/sharepicCreator/brandWords.js';
import { createCutOutPainter } from '../../services/sharepicCreator/cutOut.js';
import { DraftFailedError, draftSharepic } from '../../services/sharepicCreator/draftAgent.js';
import { draftFailedBody } from '../../services/sharepicCreator/draftFailure.js';
import { reviewSharepic } from '../../services/sharepicCreator/review.js';
import {
  SharepicSaveRejected,
  saveWidgetSharepic,
} from '../../services/sharepicCreator/saveWidgetSharepic.js';
import { widgetPhotoUrls } from '../../services/sharepicCreator/widgetPhotoUrls.js';
import { createLogger } from '../../utils/logger.js';

import type { UserLocale } from '../../agents/langgraph/ChatGraph/types.js';

const log = createLogger('mcpSharepicApp');

export const SHAREPIC_WIDGET_URI = 'ui://gruenerator/sharepic.html';
/** MCP Apps' own mime type: the host renders it as an interactive iframe. */
export const MCP_APP_MIME_TYPE = 'text/html;profile=mcp-app';
/** Written by the `mcp-widget-manifest` plugin in apps/web/vite.config.ts. */
export const SHAREPIC_WIDGET_MANIFEST_PATH = '/mcp/sharepic-widget.json';

/** `ui/resourceUri` is the pre-2026 key; ext-apps still writes both. */
const widgetMeta = (visibility: ('model' | 'app')[] | null) => ({
  ui: { resourceUri: SHAREPIC_WIDGET_URI, ...(visibility ? { visibility } : {}) },
  'ui/resourceUri': SHAREPIC_WIDGET_URI,
});

const text = (value: string, isError = false): CallToolResult => ({
  content: [{ type: 'text' as const, text: value }],
  ...(isError ? { isError: true } : {}),
});

/** The first slide's headline (else its first text), for the model's summary. */
export function sharepicHeadline(spec: SharepicSpec): string | null {
  for (const item of spec.slides[0]?.items ?? []) {
    const raw =
      item.type === 'headline'
        ? item.lines.join(' ')
        : 'text' in item && typeof item.text === 'string'
          ? item.text
          : '';
    const clean = stripInlineMarks(raw).replace(/\s+/g, ' ').trim();
    if (clean) return clean;
  }
  return null;
}

/** The shell the host renders. Everything heavy comes from the web build. */
export function sharepicWidgetHtml(appBase: string): string {
  const app = JSON.stringify(appBase);
  return `<!doctype html>
<html lang="de">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<base href="${appBase}/">
<style>
  :root { color-scheme: light dark; }
  body { margin: 0; font: 14px/1.4 var(--font-sans, system-ui, sans-serif); color: var(--color-text-primary, #1a1a1a); background: transparent; }
  #root { padding: 12px; }
  .status { color: var(--color-text-secondary, #555); }
  .error { color: var(--color-text-danger, #b00020); }
</style>
</head>
<body>
<div id="root"><p class="status" role="status">Sharepic wird gezeichnet …</p></div>
<script type="module">
const APP = ${app};
const root = document.getElementById('root');
try {
  const res = await fetch(APP + ${JSON.stringify(SHAREPIC_WIDGET_MANIFEST_PATH)}, { cache: 'no-store' });
  if (!res.ok) throw new Error('manifest ' + res.status);
  const { entry } = await res.json();
  // The entry registers itself: an app build may drop entry exports.
  await import(APP + entry);
  const widget = globalThis.GrueneratorSharepicWidget;
  if (!widget) throw new Error('widget entry did not register');
  await widget.mount(root);
} catch (err) {
  console.error('[gruenerator] sharepic widget failed to load', err);
  root.innerHTML = '<p class="error" role="alert">Das Sharepic-Widget konnte nicht geladen werden. Erstelle das Sharepic im Grünerator-Chat unter ' + APP.replace(/^https?:\\/\\//, '') + '/chat.</p>';
}
</script>
</body>
</html>`;
}

/**
 * The painters a draft may call over MCP: only the cut-out (rembg removes a
 * photo's background, it paints nothing). The FLUX painters for a Faktenbild's
 * scene and an infographic's illustrations stay off — Anthropic's connector
 * directory does not accept tools that generate images with AI models. The
 * draft is built for that: a Faktenbild without a scene falls back to a colour,
 * infographic points keep no picture (draftAgent `checkForm`, `paintIllustrations`).
 */
const paintersFor = (userId: string) => ({
  cutOut: createCutOutPainter(userId),
});

function guarded<A>(name: string, fn: (args: A) => Promise<CallToolResult>) {
  return async (args: A): Promise<CallToolResult> => {
    try {
      return await fn(args);
    } catch (err) {
      log.error(`tool ${name} failed:`, err);
      Sentry.captureException(err, { tags: { mcp_tool: name } });
      return text('Aktion fehlgeschlagen — bitte erneut versuchen.', true);
    }
  };
}

export interface SharepicAppOptions {
  userId: string;
  userLocale: UserLocale;
  /** Tests only; production renders from APP_BASE_URL. */
  appBase?: string;
}

/** Registers `create_sharepic`, its two app-only helpers and the widget. Needs `content:write`. */
export function registerSharepicApp(server: McpServer, opts: SharepicAppOptions): void {
  const { userId } = opts;
  const appBase = opts.appBase ?? APP_BASE_URL;
  const locale = opts.userLocale === 'de-AT' ? 'de-AT' : 'de-DE';

  server.registerTool(
    'create_sharepic',
    {
      title: 'Sharepic erstellen',
      description:
        'Entwirft ein Sharepic (Social-Media-Grafik im Design der Grünen) und zeigt es als interaktives Widget: dort wird es gezeichnet, geprüft und mit einem Klick als Design gespeichert, mit Link ins Grünerator-Studio. Übergib in "auftrag" Thema, Kernaussage und alle Fakten, Zahlen und Daten, die draufstehen sollen. Größe nur angeben, wenn die Person eine nennt.',
      inputSchema: {
        auftrag: z
          .string()
          .trim()
          .min(1)
          .max(2000)
          .describe('Was das Sharepic sagen soll, mit allen Fakten'),
        groesse: sharepicSizeSchema.optional().describe('Seitenverhältnis, Standard 4:5'),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
      _meta: widgetMeta(null),
    },
    guarded('create_sharepic', async ({ auftrag, groesse }) => {
      let draft: Awaited<ReturnType<typeof draftSharepic>>;
      try {
        draft = await draftSharepic(
          auftrag,
          locale,
          null,
          [],
          paintersFor(userId),
          null,
          auftrag,
          null,
          null,
          true,
          requestedBrand(auftrag),
          false,
          auftrag,
          false,
          groesse ? [groesse] : sharepicSizeSchema.options
        );
      } catch (err) {
        if (!(err instanceof DraftFailedError)) throw err;
        log.warn(`draft failed: ${err.message}`);
        return text(
          `Das Sharepic konnte nicht entworfen werden: ${draftFailedBody(err).error}`,
          true
        );
      }
      const headline = sharepicHeadline(draft.spec);
      const slides = draft.spec.slides.length;
      return {
        content: [
          {
            type: 'text' as const,
            text: [
              `Sharepic entworfen${headline ? `: „${headline}“` : ''} (${slides === 1 ? 'ein Bild' : `Karussell mit ${slides} Bildern`}).`,
              draft.hinweis ?? null,
              'Das Widget zeichnet und prüft es; dort speichert die Person es und öffnet es im Studio. Zeigt der Client kein Widget, lässt sich das Sharepic im Grünerator-Chat erstellen.',
            ]
              .filter(Boolean)
              .join('\n'),
          },
        ],
        structuredContent: {
          spec: draft.spec,
          attributions: draft.attributions,
          brief: auftrag,
          photoUrls: await widgetPhotoUrls(draft.spec),
          appBase,
        },
      };
    })
  );

  server.registerTool(
    'sharepic_review',
    {
      title: 'Sharepic prüfen (Widget)',
      description: 'Intern: das Widget lässt ein gerendertes Sharepic gegen den Auftrag prüfen.',
      inputSchema: {
        spec: z.record(z.string(), z.unknown()),
        brief: z.string().trim().min(1).max(2000),
        image: z.string().startsWith('data:image/').max(3_000_000),
      },
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
      _meta: widgetMeta(['app']),
    },
    guarded('sharepic_review', async ({ spec, brief, image }) => {
      const parsed = sharepicSpecSchema.safeParse(spec);
      if (!parsed.success) return text('Ungültiger Entwurf.', true);
      const review = await reviewSharepic(parsed.data, brief, image, 'draft');
      return {
        content: [{ type: 'text' as const, text: JSON.stringify(review) }],
        structuredContent: review,
      };
    })
  );

  server.registerTool(
    'sharepic_save',
    {
      title: 'Sharepic speichern (Widget)',
      description: 'Intern: das Widget speichert ein gerendertes Sharepic als Design.',
      inputSchema: {
        canvasType: canvasTemplateTypeSchema,
        initialProps: z.record(z.string(), z.unknown()),
        format: z.string().max(40).nullable(),
        title: z.string().max(120).nullable(),
        thumbnail: z.string().startsWith('data:image/').max(3_000_000),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
      _meta: widgetMeta(['app']),
    },
    guarded('sharepic_save', async (body) => {
      try {
        const saved = await saveWidgetSharepic(userId, body);
        const studioUrl = `${appBase}${saved.studioUrl}`;
        return {
          content: [{ type: 'text' as const, text: `Gespeichert: ${studioUrl}` }],
          structuredContent: { canvasId: saved.canvasId, studioUrl },
        };
      } catch (err) {
        if (err instanceof SharepicSaveRejected) return text(err.message, true);
        throw err;
      }
    })
  );

  server.registerResource(
    'Sharepic',
    SHAREPIC_WIDGET_URI,
    {
      title: 'Sharepic-Widget',
      description: 'Zeichnet, prüft und speichert ein Sharepic aus create_sharepic.',
      mimeType: MCP_APP_MIME_TYPE,
    },
    () => ({
      contents: [
        {
          uri: SHAREPIC_WIDGET_URI,
          mimeType: MCP_APP_MIME_TYPE,
          text: sharepicWidgetHtml(appBase),
          _meta: {
            ui: {
              prefersBorder: true,
              csp: {
                // Live stock photos come straight from Unsplash, which sends ACAO *.
                resourceDomains: [appBase, 'https://images.unsplash.com'],
                connectDomains: [appBase],
                baseUriDomains: [appBase],
              },
            },
          },
        },
      ],
    })
  );
}
