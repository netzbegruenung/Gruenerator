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
  SHAREPIC_FORMS,
  sharepicBrandSchema,
  sharepicSizeSchema,
  sharepicSpecSchema,
  sharepicVorlageThumbPath,
  stripInlineMarks,
  type SharepicDraftResponse,
  type SharepicFormId,
  type SharepicSpec,
  type SharepicVorlage,
} from '@gruenerator/contracts';
import { type CallToolResult, type McpServer } from '@modelcontextprotocol/server';
import * as Sentry from '@sentry/node';
import sharp from 'sharp';
import { z } from 'zod';

import { APP_BASE_URL } from '../../config/mcpServer.js';
import {
  CanvasRenderFailedError,
  CanvasRenderUnavailableError,
  isHtmlRenderConfigured,
} from '../../services/canvasRender/canvasRenderService.js';
import { requestedBrand } from '../../services/sharepicCreator/brandWords.js';
import { createCutOutPainter, createPhotoLoader } from '../../services/sharepicCreator/cutOut.js';
import { DraftFailedError, draftSharepic } from '../../services/sharepicCreator/draftAgent.js';
import { draftFailedBody } from '../../services/sharepicCreator/draftFailure.js';
import { FORM_RECIPES } from '../../services/sharepicCreator/forms.js';
import {
  freehandTexteSchema,
  freehandVorgabenSchema,
} from '../../services/sharepicCreator/freehand/brief.js';
import {
  drawFreehand,
  FreehandFailedError,
  type FreehandOrder,
} from '../../services/sharepicCreator/freehand/draw.js';
import {
  freehandImagePath,
  loadFreehandImage,
} from '../../services/sharepicCreator/freehand/imageStore.js';
import { photoCredits } from '../../services/sharepicCreator/freehand/photos.js';
import {
  loadMcpFreehandDraft,
  loadMcpSharepicDraft,
  loadSavedSlides,
  storeMcpFreehandDraft,
  storeMcpSharepicDraft,
  storeSavedSlides,
} from '../../services/sharepicCreator/mcpDraftStore.js';
import { reviewSharepic } from '../../services/sharepicCreator/review.js';
import {
  SharepicSaveRejected,
  saveFreehandImages,
  saveWidgetSharepic,
} from '../../services/sharepicCreator/saveWidgetSharepic.js';
import { textsOf } from '../../services/sharepicCreator/slideTexts.js';
import { draftFromVorlage } from '../../services/sharepicCreator/vorlageDraft.js';
import { widgetPhotoUrls } from '../../services/sharepicCreator/widgetPhotoUrls.js';
import {
  getSharepicVorlage,
  listSharepicVorlagen,
} from '../../services/sharepicVorlagen/catalog.js';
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

/** What each slide says, so the model sees a slide that came out bare without seeing the image. */
export function slideTextLines(spec: SharepicSpec): string[] {
  return spec.slides.map((slide, i) => {
    const said = textsOf(slide)
      .map((t) => stripInlineMarks(t).replace(/\s+/g, ' ').trim())
      .filter(Boolean)
      .join(' · ');
    return `Folie ${i + 1}: ${said || '(ohne Text)'}`;
  });
}

/**
 * A failed draft as the client model reads it. The creator's text speaks to a
 * person in the chat („Sag mir, was dir lieber ist“); here a model reads it,
 * and a carousel that broke the slide count was almost always ordered one
 * slide per call (live 19.12.2026: „Slide 2 von 5 eines Karussells …“).
 */
export function mcpDraftFailedText(err: DraftFailedError, lead: string): string {
  if (err.reason === 'carousel_slide_count') {
    return `${lead}: Ein Karussell braucht 2 bis 8 Folien in EINEM Auftrag. Rufe create_sharepic nie je Folie auf: Gib alle Folien mit ihren Texten, Zahlen und Quellen zusammen in einen Auftrag, oder bestelle ausdrücklich ein einzelnes Bild.`;
  }
  return `${lead}: ${draftFailedBody(err).error}`;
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
  loadPhoto: createPhotoLoader(userId),
});

/**
 * The forms a person or the client model may order over MCP. A Faktenbild is
 * a painted scene, and nothing paints here (see `paintersFor`).
 */
const MCP_FORMS = SHAREPIC_FORMS.map((f) => f.id).filter(
  (id): id is Exclude<SharepicFormId, 'faktenbild'> => id !== 'faktenbild'
);
const mcpFormSchema = z.enum(
  MCP_FORMS as [Exclude<SharepicFormId, 'faktenbild'>, ...Exclude<SharepicFormId, 'faktenbild'>[]]
);

/** What `sharepic_review` accepts as the brief. */
const BRIEF_MAX = 2000;

const formList = MCP_FORMS.map((id) => `${id}: ${FORM_RECIPES[id].wann}`).join('; ');

function vorlageLine(v: SharepicVorlage): string {
  const seiten = v.spec.slides.length > 1 ? `, ${v.spec.slides.length} Seiten` : '';
  return `- ${v.id} · ${v.titel} (${v.form}${seiten}): ${v.anlass ?? v.beschreibung}`;
}

/** What the model reads after a draft: what it shows, what went differently, what else would fit. */
function draftSummary(
  draft: SharepicDraftResponse & { offen?: string },
  ref: string,
  opts: { vorlage?: SharepicVorlage | null; revised?: boolean } = {}
): string {
  const headline = sharepicHeadline(draft.spec);
  const slides = draft.spec.slides.length;
  // Only forms the client can order here: the draft also names a Faktenbild.
  const alternativen = (draft.alternativen ?? []).filter((f) =>
    (MCP_FORMS as readonly string[]).includes(f)
  );
  const vorlage = opts.vorlage ?? null;
  return [
    `Sharepic ${opts.revised ? 'überarbeitet' : 'entworfen'}${vorlage ? ` aus der Vorlage „${vorlage.titel}“` : ''}${headline ? `: „${headline}“` : ''} (${slides === 1 ? 'ein Bild' : `Karussell mit ${slides} Bildern`}).`,
    `Was draufsteht:\n${slideTextLines(draft.spec).join('\n')}`,
    'Fehlt auf einer Folie etwas, das der Auftrag verlangt, überarbeite den Entwurf mit sharepic_ueberarbeiten, statt die Person selbst prüfen zu lassen.',
    draft.hinweis ?? null,
    draft.offen ? `Nicht umgesetzt: ${draft.offen}` : null,
    alternativen.length
      ? `Andere Formen, die zum Auftrag passen: ${alternativen.join(', ')}. Biete sie der Person an; mit form= entsteht ein neuer Entwurf.`
      : null,
    `Entwurf: ${ref} (24 Stunden gültig). Änderungswünsche der Person gibst du mit diesem Entwurf an sharepic_ueberarbeiten.`,
    'Das Widget zeichnet und prüft es; dort speichert die Person es und öffnet es im Studio. Zeigt der Client kein Widget, lässt sich das Sharepic im Grünerator-Chat erstellen.',
  ]
    .filter(Boolean)
    .join('\n');
}

/** Stores the draft for revisions and hands the widget what it renders. */
async function draftResult(
  userId: string,
  appBase: string,
  draft: SharepicDraftResponse & { offen?: string },
  brief: string,
  opts: { vorlage?: SharepicVorlage | null; revised?: boolean } = {}
): Promise<CallToolResult> {
  const ref = await storeMcpSharepicDraft(userId, {
    spec: draft.spec,
    attributions: draft.attributions,
    brief,
  });
  return {
    content: [{ type: 'text' as const, text: draftSummary(draft, ref, opts) }],
    structuredContent: {
      spec: draft.spec,
      attributions: draft.attributions,
      brief,
      photoUrls: await widgetPhotoUrls(draft.spec),
      appBase,
      entwurf: ref,
    },
  };
}

const GESTALTUNG = z.enum(['baukasten', 'frei']);

const FREI_HINWEIS =
  'Ein freies Sharepic ist ein fertiges Bild, kein Design: Das Widget zeigt es und speichert es in die Mediathek; im Studio lässt es sich nicht bearbeiten. Zeigt der Client kein Widget, ist es nicht zu sehen – sag der Person das.';

/** The order plus what was changed, within the cap; the start holds the topic, so it stays. */
function withChange(brief: string, wunsch: string): string {
  const change = `\n\nÄnderung: ${wunsch}`;
  return `${brief.slice(0, Math.max(0, BRIEF_MAX - change.length))}${change}`.slice(0, BRIEF_MAX);
}

const noGjFreehand = () =>
  text(
    'Für das Design der Grünen Jugend gibt es die freie Gestaltung nicht. Nimm den Baukasten (create_sharepic ohne gestaltung).',
    true
  );

/** Draws a free sharepic, stores it and says what the model has to know. */
async function freehandResult(
  userId: string,
  appBase: string,
  order: FreehandOrder,
  revised: boolean
): Promise<CallToolResult> {
  let drawing;
  try {
    drawing = await drawFreehand(order);
  } catch (err) {
    if (err instanceof FreehandFailedError) return text(err.message, true);
    if (err instanceof CanvasRenderUnavailableError || err instanceof CanvasRenderFailedError) {
      log.warn(`free sharepic not rendered: ${err.message}`);
      return text(
        'Die freie Gestaltung ist gerade nicht verfügbar. Versuch es später oder erstelle das Sharepic mit gestaltung="baukasten".',
        true
      );
    }
    throw err;
  }
  const images = await Promise.all(
    drawing.images.map((png) =>
      sharp(png).jpeg({ quality: 92, chromaSubsampling: '4:4:4' }).toBuffer()
    )
  );
  const { auftrag, vorgaben, locale, groesse, previous } = order;
  const ref = await storeMcpFreehandDraft(userId, {
    auftrag: previous ? withChange(auftrag, previous.wunsch) : auftrag,
    vorgaben,
    locale,
    groesse,
    slides: drawing.slides,
    images,
  });
  if (!ref) {
    return text(
      'Das Sharepic ist gezeichnet, konnte aber nicht abgelegt werden und ist deshalb nicht zu sehen. Versuch es gleich noch einmal.',
      true
    );
  }
  const credits = await photoCredits(drawing.slides.flatMap((s) => Object.values(s.photos)));
  const count = drawing.slides.length;
  const summary = [
    `Freies Sharepic ${revised ? 'überarbeitet' : 'entworfen'} (${count === 1 ? 'ein Bild' : `${count} Bilder`}, ${groesse}).`,
    `Was draufsteht:\n${vorgaben.texte.map((t, i) => `Folie ${i + 1}: ${t.join(' · ')}`).join('\n')}`,
    drawing.offen.length ? `Noch nicht sauber: ${drawing.offen.join(' · ')}` : null,
    credits.length ? `Fotos: ${credits.join(', ')}` : null,
    `Entwurf: ${ref} (24 Stunden gültig). Änderungswünsche gibst du mit diesem Entwurf an sharepic_ueberarbeiten; ändern sich Texte, dort zusätzlich die vollständige neue Liste in "texte".`,
    FREI_HINWEIS,
  ]
    .filter(Boolean)
    .join('\n');
  return {
    content: [{ type: 'text' as const, text: summary }],
    structuredContent: { gestaltung: 'frei', entwurf: ref, appBase },
  };
}

const gone = () =>
  text(
    'Diesen Entwurf gibt es nicht (mehr): Entwürfe gelten 24 Stunden. Entwirf das Sharepic mit create_sharepic neu.',
    true
  );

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

/** Registers `create_sharepic`, its revision, the Vorlagen list, four app-only helpers and the widget. Needs `content:write`. */
export function registerSharepicApp(server: McpServer, opts: SharepicAppOptions): void {
  const { userId } = opts;
  const appBase = opts.appBase ?? APP_BASE_URL;
  const locale = opts.userLocale === 'de-AT' ? 'de-AT' : 'de-DE';

  server.registerTool(
    'sharepic_vorlagen',
    {
      title: 'Sharepic-Vorlagen ansehen',
      description:
        'Listet die Sharepic-Vorlagen des Grünerator-Katalogs für das Land der Person: Id, Titel, Form und wofür sie passt. Eine gewählte Vorlage gibst du create_sharepic als "vorlage"; deren Aufbau bleibt, Texte und Fotos kommen aus dem Auftrag. Wähle nach der Struktur des Inhalts (eine Kernbotschaft, ein Zitat, eine Zahl, ein Termin, mehrere Argumente) und schlage der Person höchstens drei mit je einem Satz vor. Erstellt nichts.',
      inputSchema: {
        design: sharepicBrandSchema
          .optional()
          .describe(
            '"gruene-jugend" nur, wenn die Person das Design der Grünen Jugend will; Standard "gruene"'
          ),
      },
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    },
    guarded('sharepic_vorlagen', ({ design }) => {
      const vorlagen = listSharepicVorlagen(locale, design ?? 'gruene');
      if (vorlagen.length === 0) {
        return Promise.resolve(
          text(
            'Für dieses Land und Design gibt es keine Vorlagen. Entwirf das Sharepic ohne Vorlage.'
          )
        );
      }
      return Promise.resolve({
        content: [
          {
            type: 'text' as const,
            text: `Vorlagen (${locale}):\n${vorlagen.map(vorlageLine).join('\n')}\n\nVorschaubilder öffnen sich nur für die angemeldete Person im Browser.`,
          },
        ],
        structuredContent: {
          vorlagen: vorlagen.map((v) => ({
            id: v.id,
            titel: v.titel,
            form: v.form,
            passtFuer: v.anlass ?? v.beschreibung,
            seiten: v.spec.slides.length,
            vorschau: `${appBase}${sharepicVorlageThumbPath(v.id, 1, v.thumbVersion)}`,
          })),
        },
      });
    })
  );

  server.registerTool(
    'create_sharepic',
    {
      title: 'Sharepic erstellen',
      description: `Entwirft ein Sharepic (Social-Media-Grafik im Design der Grünen) und zeigt es als interaktives Widget: dort wird es gezeichnet, geprüft und mit einem Klick als Design gespeichert, mit Link ins Grünerator-Studio. Übergib in "auftrag" Thema, Kernaussage und alle Fakten, Zahlen, Daten und Orte, die draufstehen sollen; Texte, die wörtlich draufstehen sollen, in Anführungszeichen. Ein Karussell (2–8 Folien) entsteht in EINEM Aufruf: alle Folien mit ihren Inhalten in einen Auftrag („Folie 1: …, Folie 2: …“), nie ein Aufruf je Folie. Form und Vorlage sind optional: ohne sie wählt der Grünerator selbst. Größe nur angeben, wenn die Person eine nennt. Gemalte KI-Bilder entstehen hier nicht: Fotos kommen aus der Stockfoto-Suche, sonst ist der Hintergrund eine Markenfarbe. Standard ist der Baukasten. gestaltung="frei" nur, wenn die Person ausdrücklich eine freie oder ungewöhnliche Gestaltung will oder etwas, wofür keine Form passt (Weihnachtskarte, Gutschein, Eintrittskarte, Rezeptkarte …): dann sind "vorgaben" mit allen Texten Pflicht, "form" und "vorlage" entfallen, und es entsteht ein fertiges Bild für die Mediathek, das sich nicht im Studio bearbeiten lässt.`,
      inputSchema: {
        auftrag: z
          .string()
          .trim()
          .min(1)
          .max(2000)
          .describe('Was das Sharepic sagen soll, mit allen Fakten'),
        form: mcpFormSchema
          .optional()
          .describe(
            `Bauform, nur wenn die Person sie nennt oder ihr sie vorgeschlagen und sie zugestimmt hat. Fehlt dem Auftrag das Material dafür, nimmt der Grünerator eine passende andere oder fragt nach. Formen: ${formList}`
          ),
        vorlage: z
          .string()
          .trim()
          .min(1)
          .max(80)
          .optional()
          .describe(
            'Id einer Vorlage aus sharepic_vorlagen; dann gilt deren Form, "form" entfällt'
          ),
        groesse: sharepicSizeSchema.optional().describe('Seitenverhältnis, Standard 4:5'),
        gestaltung: GESTALTUNG.optional().describe(
          '"baukasten" (Standard): Aufbau aus den Formen, im Studio bearbeitbar. "frei": frei gestaltetes Bild, nur auf Wunsch oder wenn keine Form passt'
        ),
        vorgaben: freehandVorgabenSchema
          .optional()
          .describe('Nur und immer bei gestaltung="frei": der genaue Auftrag'),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
      _meta: widgetMeta(null),
    },
    guarded('create_sharepic', async (args) => {
      const { auftrag, form, vorlage: vorlageId, groesse, gestaltung, vorgaben } = args;
      if (gestaltung === 'frei') {
        if (form || vorlageId) {
          return text(
            '"form" und "vorlage" gelten nur für den Baukasten. Lass sie bei gestaltung="frei" weg oder nimm gestaltung="baukasten".',
            true
          );
        }
        if (!vorgaben) {
          return text(
            'gestaltung="frei" braucht "vorgaben": mindestens "texte" mit jedem Text, der auf dem Bild stehen soll. Frag die Person nach fehlenden Angaben, erfinde keine.',
            true
          );
        }
        const { motiv, stimmung, aufbau } = vorgaben;
        if (requestedBrand([auftrag, motiv, stimmung, aufbau].filter(Boolean).join('\n'))) {
          return noGjFreehand();
        }
        if (!isHtmlRenderConfigured()) {
          return text(
            'Die freie Gestaltung ist auf diesem Server nicht verfügbar. Nimm den Baukasten (ohne gestaltung).',
            true
          );
        }
        return freehandResult(
          userId,
          appBase,
          { auftrag, vorgaben, locale, groesse: groesse ?? '4:5' },
          false
        );
      }
      if (vorgaben) {
        return text(
          '"vorgaben" gelten nur für gestaltung="frei". Für den Baukasten gehört alles in "auftrag".',
          true
        );
      }
      const sizes = groesse ? [groesse] : sharepicSizeSchema.options;
      let vorlage: SharepicVorlage | null = null;
      if (vorlageId) {
        const found = getSharepicVorlage(vorlageId);
        // Only the person's own country: the other country's design is not one they can use.
        if (!found || found.locale !== locale) {
          return text(
            `Unbekannte Vorlage "${vorlageId}". Hol die Ids mit sharepic_vorlagen.`,
            true
          );
        }
        vorlage = found;
      }
      let draft: SharepicDraftResponse;
      try {
        draft = vorlage
          ? await draftFromVorlage({
              vorlage,
              prompt: auftrag,
              brief: auftrag,
              locale,
              photos: [],
              painters: paintersFor(userId),
              sizes,
            })
          : await draftSharepic(
              auftrag,
              locale,
              null,
              [],
              paintersFor(userId),
              form ?? null,
              auftrag,
              null,
              null,
              true,
              requestedBrand(auftrag),
              false,
              auftrag,
              false,
              sizes
            );
      } catch (err) {
        if (!(err instanceof DraftFailedError)) throw err;
        log.warn(`draft failed: ${err.message}`);
        return text(mcpDraftFailedText(err, 'Das Sharepic konnte nicht entworfen werden'), true);
      }
      return draftResult(userId, appBase, draft, auftrag, { vorlage });
    })
  );

  server.registerTool(
    'sharepic_ueberarbeiten',
    {
      title: 'Sharepic überarbeiten',
      description:
        'Überarbeitet einen Sharepic-Entwurf aus create_sharepic oder sharepic_ueberarbeiten nach dem Wunsch der Person (kürzere Überschrift, anderes Foto, andere Farbe, eine Seite mehr …) und zeigt das Ergebnis als neues Widget. Aufbau und Inhalte bleiben, soweit der Wunsch sie nicht ändert. Ändert nur den Entwurf: gespeicherte Designs bleiben unberührt, gespeichert wird wieder im Widget. Was nicht umsetzbar war, steht im Ergebnis. Gemalte KI-Bilder entstehen auch hier nicht.',
      inputSchema: {
        entwurf: z
          .string()
          .trim()
          .min(1)
          .max(80)
          .describe('Der Entwurf aus dem letzten Ergebnis ("sharepic-draft:…"), nie raten'),
        wunsch: z
          .string()
          .trim()
          .min(1)
          .max(2000)
          .describe(
            'Was sich ändern soll, in den Worten der Person; Texte, die wörtlich draufstehen sollen, in Anführungszeichen'
          ),
        texte: freehandTexteSchema
          .optional()
          .describe(
            'Nur für freie Entwürfe und nur, wenn sich Texte ändern: die vollständige neue Liste aller Texte je Folie, wörtlich. Ohne sie bleiben die Texte unverändert.'
          ),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
      _meta: widgetMeta(null),
    },
    guarded('sharepic_ueberarbeiten', async ({ entwurf, wunsch, texte }) => {
      const stored = await loadMcpSharepicDraft(userId, entwurf);
      if (!stored) {
        const free = await loadMcpFreehandDraft(userId, entwurf);
        if (!free) return gone();
        if (requestedBrand(wunsch)) return noGjFreehand();
        return freehandResult(
          userId,
          appBase,
          {
            auftrag: free.auftrag,
            vorgaben: { ...free.vorgaben, texte: texte ?? free.vorgaben.texte },
            locale: free.locale,
            groesse: free.groesse,
            previous: { slides: free.slides, wunsch },
          },
          true
        );
      }
      if (texte) {
        return text(
          '"texte" gilt nur für freie Entwürfe. Schreib neue Texte in Anführungszeichen in "wunsch".',
          true
        );
      }
      let draft: SharepicDraftResponse & { offen?: string };
      try {
        draft = await draftSharepic(
          wunsch,
          stored.spec.locale,
          stored.spec,
          [],
          paintersFor(userId),
          null,
          wunsch,
          null,
          null,
          false,
          null,
          false,
          wunsch,
          true
        );
      } catch (err) {
        if (!(err instanceof DraftFailedError)) throw err;
        log.warn(`revision failed: ${err.message}`);
        return text(mcpDraftFailedText(err, 'Das Sharepic konnte nicht überarbeitet werden'), true);
      }
      // The review checks the result against everything asked for so far, within sharepic_review's cap.
      return draftResult(userId, appBase, draft, withChange(stored.brief, wunsch), {
        revised: true,
      });
    })
  );

  server.registerTool(
    'sharepic_review',
    {
      title: 'Sharepic prüfen (Widget)',
      description: 'Intern: das Widget lässt ein gerendertes Sharepic gegen den Auftrag prüfen.',
      inputSchema: {
        spec: z.record(z.string(), z.unknown()),
        brief: z.string().trim().min(1).max(BRIEF_MAX),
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

  server.registerTool(
    'sharepic_bild',
    {
      title: 'Freies Sharepic laden (Widget)',
      description: 'Intern: das Widget holt die Bilder eines freien Sharepic-Entwurfs.',
      inputSchema: { entwurf: z.string().trim().min(1).max(80) },
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
      _meta: widgetMeta(['app']),
    },
    guarded('sharepic_bild', async ({ entwurf }) => {
      const free = await loadMcpFreehandDraft(userId, entwurf);
      if (!free) return gone();
      return {
        content: [{ type: 'text' as const, text: `${free.imageIds.length} Bild(er)` }],
        // Addresses, not bytes: hosts cut a tool result at about 150k characters.
        structuredContent: {
          bilder: free.imageIds.map((i) => `${appBase}${freehandImagePath(i)}`),
        },
      };
    })
  );

  server.registerTool(
    'sharepic_bild_speichern',
    {
      title: 'Freies Sharepic speichern (Widget)',
      description: 'Intern: das Widget speichert ein freies Sharepic in die Mediathek.',
      inputSchema: { entwurf: z.string().trim().min(1).max(80) },
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
      _meta: widgetMeta(['app']),
    },
    guarded('sharepic_bild_speichern', async ({ entwurf }) => {
      const free = await loadMcpFreehandDraft(userId, entwurf);
      if (!free) return gone();
      const images = (await Promise.all(free.imageIds.map(loadFreehandImage))).filter(
        (image) => image !== null
      );
      if (images.length < free.imageIds.length) return gone();
      await saveFreehandImages(
        userId,
        images,
        free.vorgaben.texte,
        await loadSavedSlides(userId, entwurf),
        (tokens) => storeSavedSlides(userId, entwurf, tokens)
      );
      const mediathekUrl = `${appBase}/workplace`;
      return {
        content: [{ type: 'text' as const, text: `In der Mediathek gespeichert: ${mediathekUrl}` }],
        structuredContent: { mediathekUrl },
      };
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
