import {
  sharepicFormatSchema,
  WIDE_FORMATS,
  wideFormatIdSchema,
  type SharepicFormat,
  type WideFormatId,
} from '@gruenerator/contracts';

import { isAdminOnlyPath } from '../../config/adminToolsGate';
import { CANVAS_TOOLS, filterWorkplaceTools } from '../../config/workplaceToolsConfig';

/** The canvas formats the Studio starts a design in. Print has its own way in (`/vorlagen`). */
export type StudioCanvasFormat = SharepicFormat | WideFormatId | 'slide-16-9';

const STUDIO_CANVAS_FORMATS: readonly string[] = [
  ...sharepicFormatSchema.options,
  ...wideFormatIdSchema.options,
  'slide-16-9',
];

export const isStudioCanvasFormat = (value: string | null): value is StudioCanvasFormat =>
  value !== null && STUDIO_CANVAS_FORMATS.includes(value);

type StudioFormatTarget =
  | { kind: 'canvas'; format: StudioCanvasFormat }
  /** A tool with its own page; `toolId` is its `CANVAS_TOOLS` id where an instance can switch it off. */
  | { kind: 'path'; path: string; toolId?: string }
  | { kind: 'whiteboard' };

interface StudioFormatDef {
  id: string;
  title: string;
  /** The size or kind line under the title. */
  detail: string;
  /** Width to height of the miniature sheet. */
  ratio: readonly [number, number];
  /** The document title a new design of this format gets. */
  newTitle?: string;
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

/** The format strip of the Studio start page, in its order. */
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
    target: { kind: 'path', path: '/studio/ki-schnitt' },
  },
  {
    id: 'praesentation',
    title: 'Präsentation',
    detail: '16:9',
    ratio: [16, 9],
    target: { kind: 'canvas', format: 'slide-16-9' },
  },
  {
    id: 'whiteboard',
    title: 'Whiteboard',
    detail: 'freie Fläche',
    ratio: [4, 3],
    target: { kind: 'whiteboard' },
  },
  wide('post-landscape'),
  wide('newsletter-header'),
  wide('cover-wide'),
  wide('web-banner'),
  {
    id: 'sticker',
    title: 'Sticker',
    detail: 'freigestellt',
    ratio: [1, 1],
    target: { kind: 'path', path: '/studio/sticker/neu' },
  },
] as const satisfies readonly StudioFormatDef[];

export type StudioFormat = (typeof STUDIO_FORMATS)[number];
export type StudioFormatId = StudioFormat['id'];

/** The strip without the tools this instance does not offer or this person may not see yet. */
export function visibleStudioFormats(canSeeAdminTools: boolean): StudioFormat[] {
  const offered = new Set(filterWorkplaceTools(CANVAS_TOOLS).map((tool) => tool.id));
  return STUDIO_FORMATS.filter((format) => {
    if (format.target.kind === 'path' && isAdminOnlyPath(format.target.path) && !canSeeAdminTools)
      return false;
    const toolId = 'toolId' in format.target ? (format.target.toolId ?? null) : null;
    return toolId === null || offered.has(toolId);
  });
}

/** The title a new canvas of this format starts with. */
export function newDesignTitle(format: StudioCanvasFormat): string {
  const entry = STUDIO_FORMATS.find(
    (f) => f.target.kind === 'canvas' && f.target.format === format
  );
  return (entry && 'newTitle' in entry ? entry.newTitle : null) ?? 'Neues Design';
}

/** Where a format tile links to; the whiteboard is created on the click instead. */
export function studioFormatHref(format: StudioFormat): string | null {
  if (format.target.kind === 'canvas') return `/studio/sharepic/neu?format=${format.target.format}`;
  if (format.target.kind === 'path') return format.target.path;
  return null;
}
