import {
  LINK_PAGE_NAME,
  sharepicFormatSchema,
  WIDE_FORMATS,
  wideFormatIdSchema,
  type SharepicFormat,
  type WideFormatId,
} from '@gruenerator/contracts';

import { PRINT_PRODUCTS, type PrintProductId } from './printProducts.js';

/**
 * The Workplace's format strip, shared by web and app. Which tiles a person sees
 * (admin-only pages, tools an instance switches off, what a phone can open) is
 * each platform's call; this list only says what exists and where it leads.
 */

/** The canvas formats the Studio starts a design in. Print has its own way in (`/vorlagen`). */
export type StudioCanvasFormat = SharepicFormat | WideFormatId | 'slide-16-9';

const STUDIO_CANVAS_FORMATS: readonly string[] = [
  ...sharepicFormatSchema.options,
  ...wideFormatIdSchema.options,
  'slide-16-9',
];

export const isStudioCanvasFormat = (value: string | null): value is StudioCanvasFormat =>
  value !== null && STUDIO_CANVAS_FORMATS.includes(value);

/**
 * What a tile does on the click instead of linking somewhere: create an empty
 * office document or board, open a PDF or an import, or show the template gallery.
 */
export type StudioFormatAction =
  'doc' | 'sheet' | 'board' | 'whiteboard' | 'pdf' | 'import' | 'vorlagen';

/** `toolId`: the web's tool id (`CANVAS_TOOLS`, `OFFICE_SUITE_TOOLS`) where an instance can switch it off. */
type StudioFormatTarget =
  | { kind: 'canvas'; format: StudioCanvasFormat }
  /** A tool with its own page. */
  | { kind: 'path'; path: string; toolId?: string }
  | { kind: 'action'; action: StudioFormatAction; toolId?: string };

interface StudioFormatDef {
  id: string;
  title: string;
  /** The size or kind line under the title. */
  detail: string;
  /** Width to height of the miniature sheet. */
  ratio: readonly [number, number];
  /** The document title a new design of this format gets. */
  newTitle?: string;
  /** Instance admins and accounts unlocked for KI-Schnitt; web's `adminToolsGate` gates the page itself. */
  kiSchnittOnly?: boolean;
  /** Only accounts unlocked for Sites; `sitesEntitlement.ts` in the API decides. */
  sitesOnly?: boolean;
  target: StudioFormatTarget;
}

const wide = (id: WideFormatId): StudioFormatDef => ({
  id,
  title: WIDE_FORMATS[id].label,
  detail: `${WIDE_FORMATS[id].width} × ${WIDE_FORMATS[id].height}`,
  ratio: [WIDE_FORMATS[id].width, WIDE_FORMATS[id].height],
  newTitle: WIDE_FORMATS[id].label,
  target: { kind: 'canvas', format: id },
});

/** Print is not started from an empty page: its tile opens the catalogue on that product. */
const print = <Id extends PrintProductId>(
  id: Id,
  detail: string,
  ratio: readonly [number, number]
) =>
  ({
    id,
    title: PRINT_PRODUCTS.find((product) => product.id === id)?.label ?? id,
    detail,
    ratio,
    target: { kind: 'path', path: `/vorlagen?cat=print&druck=${id}`, toolId: 'vorlagen' },
  }) as const satisfies StudioFormatDef;

/** The format strip of the Workplace, in its order: designs, office, video, wide formats, print. */
export const STUDIO_FORMATS = [
  {
    id: 'sharepic',
    title: 'Instagram-Beitrag',
    detail: '4:5',
    ratio: [4, 5],
    newTitle: 'Neues Sharepic',
    target: { kind: 'canvas', format: 'post-portrait' },
  },
  {
    id: 'quadrat',
    title: 'Facebook-Beitrag',
    detail: '1:1',
    ratio: [1, 1],
    newTitle: 'Neues Sharepic',
    target: { kind: 'canvas', format: 'profile-square' },
  },
  {
    id: 'story',
    title: 'Instagram-Story',
    detail: '9:16',
    ratio: [9, 16],
    newTitle: 'Neue Story',
    target: { kind: 'canvas', format: 'story-portrait' },
  },
  {
    id: 'praesentation',
    title: 'Präsentation',
    detail: '16:9',
    ratio: [16, 9],
    target: { kind: 'canvas', format: 'slide-16-9' },
  },
  {
    id: 'dokument',
    title: 'Dokument',
    detail: 'Text',
    ratio: [70, 99],
    target: { kind: 'action', action: 'doc', toolId: 'docs' },
  },
  {
    id: 'tabelle',
    title: 'Tabelle',
    detail: 'Zahlen',
    ratio: [4, 3],
    target: { kind: 'action', action: 'sheet', toolId: 'sheets' },
  },
  {
    id: 'board',
    title: 'Board',
    detail: 'Aufgaben',
    ratio: [4, 3],
    target: { kind: 'action', action: 'board', toolId: 'boards' },
  },
  {
    id: 'whiteboard',
    title: 'Whiteboard',
    detail: 'freie Fläche',
    ratio: [4, 3],
    target: { kind: 'action', action: 'whiteboard' },
  },
  {
    id: 'pdf',
    title: 'PDF öffnen',
    detail: 'bearbeiten & ausfüllen',
    ratio: [70, 99],
    target: { kind: 'action', action: 'pdf' },
  },
  {
    id: 'import',
    title: 'Importieren',
    detail: 'Datei oder Wolke',
    ratio: [1, 1],
    target: { kind: 'action', action: 'import' },
  },
  {
    id: 'vorlagen',
    title: 'Vorlagen',
    detail: 'Office',
    ratio: [1, 1],
    target: { kind: 'action', action: 'vorlagen', toolId: 'vorlagen' },
  },
  {
    id: 'reel',
    title: 'Video-Editor',
    detail: 'Video-Editor',
    ratio: [9, 16],
    target: { kind: 'path', path: '/studio/videoeditor', toolId: 'studio-videoeditor' },
  },
  {
    id: 'untertitel',
    title: 'Auto-Untertitel',
    detail: 'Video',
    ratio: [9, 16],
    target: { kind: 'path', path: '/studio/video', toolId: 'reels-untertitel' },
  },
  {
    id: 'ki-schnitt',
    title: 'KI-Schnitt',
    detail: 'Video',
    ratio: [9, 16],
    kiSchnittOnly: true,
    target: { kind: 'path', path: '/studio/ki-schnitt' },
  },
  wide('post-landscape'),
  wide('newsletter-header'),
  wide('cover-wide'),
  wide('web-banner'),
  {
    id: 'profilbild',
    title: 'Profilbild',
    detail: 'freigestellt',
    ratio: [1, 1],
    target: { kind: 'path', path: '/studio/profilbild' },
  },
  {
    id: 'sticker',
    title: 'Sticker',
    detail: 'freigestellt',
    ratio: [1, 1],
    target: { kind: 'path', path: '/studio/sticker/neu' },
  },
  print('visitenkarte', 'Druck', [85, 55]),
  print('plakat', 'Druck', [70, 99]),
  print('flyer', 'Druck', [4, 3]),
  {
    id: 'website',
    title: 'Website',
    detail: 'Sites',
    ratio: [4, 3],
    sitesOnly: true,
    target: { kind: 'path', path: '/sites/erstellen', toolId: 'sites' },
  },
  {
    id: 'linkseite',
    title: LINK_PAGE_NAME,
    detail: 'Sites',
    ratio: [9, 16],
    sitesOnly: true,
    target: { kind: 'path', path: '/sites/erstellen/formate?art=links', toolId: 'sites' },
  },
  {
    // `visitenkarte` is the printed one.
    id: 'visitenkarte-digital',
    title: 'Grüne Visitenkarte',
    detail: 'Digital',
    ratio: [9, 16],
    sitesOnly: true,
    target: { kind: 'path', path: '/sites/erstellen/formate?art=karten', toolId: 'sites' },
  },
] as const satisfies readonly StudioFormatDef[];

export type StudioFormat = (typeof STUDIO_FORMATS)[number];
export type StudioFormatId = StudioFormat['id'];

/** The title a new canvas of this format starts with. */
export function newDesignTitle(format: StudioCanvasFormat): string {
  const entry = STUDIO_FORMATS.find(
    (f) => f.target.kind === 'canvas' && f.target.format === format
  );
  return (entry && 'newTitle' in entry ? entry.newTitle : null) ?? 'Neues Design';
}

/** Where a format tile links to; an action tile does its work on the click instead. */
export function studioFormatHref(format: StudioFormat): string | null {
  if (format.target.kind === 'canvas') return `/studio/sharepic/neu?format=${format.target.format}`;
  if (format.target.kind === 'path') return format.target.path;
  return null;
}
