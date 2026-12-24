import { type WorkplaceTile } from '@gruenerator/contracts';
import {
  knownStudioFormat,
  studioFormatHref,
  type StudioFormat,
  type StudioFormatAction,
  type StudioFormatId,
} from '@gruenerator/shared/studio';

/**
 * How the Workplace sorts its formats: the groups under „Alle Formate", what
 * „Für dich" starts with and the words the search finds a format by. A new
 * format is added here once `STUDIO_FORMATS` has it; which of them a person
 * sees stays the call of `GET /api/workplace`.
 */
interface FormatEntry {
  /** The tile it stands for; the first one the server sent wins. */
  tiles: readonly [StudioFormatId, ...StudioFormatId[]];
  /** Lower case, as the search compares them. */
  keywords: readonly string[];
  /** Its word in the line under the group's name; that line names no format the person lacks. */
  detail?: string;
  /** Overrides for an entry that stands for more than one tile. */
  title?: string;
  href?: string;
}

interface FormatGroupDef {
  id: string;
  title: string;
  columns: number;
  align: 'start' | 'center' | 'end';
  /** The pictures of the fan, back to front: left, right and, with three, the middle one. */
  fan: readonly StudioFormatId[];
  formats: readonly FormatEntry[];
}

export const FORMAT_GROUPS: readonly FormatGroupDef[] = [
  {
    id: 'social',
    title: 'Social Media',
    columns: 3,
    align: 'start',
    fan: ['story', 'quadrat', 'sharepic'],
    formats: [
      {
        tiles: ['sharepic'],
        detail: 'Beitrag',
        keywords: ['instagram-beitrag', 'insta', 'post', 'sharepic', 'social'],
      },
      {
        tiles: ['story'],
        detail: 'Story',
        keywords: ['instagram-story', 'insta', 'sharepic', 'social'],
      },
      { tiles: ['quadrat'], keywords: ['facebook-beitrag', 'post', 'sharepic', 'social'] },
      { tiles: ['post-landscape'], keywords: ['linkedin-beitrag', 'post', 'sharepic', 'social'] },
      { tiles: ['cover-wide'], keywords: ['titelbild', 'cover', 'header', 'profil', 'social'] },
      { tiles: ['sticker'], detail: 'Sticker', keywords: ['sticker', 'aufkleber'] },
    ],
  },
  {
    id: 'video',
    title: 'Video',
    columns: 2,
    align: 'center',
    fan: ['ki-schnitt', 'reel'],
    formats: [
      {
        // `/video` offers the Video-Editor and the subtitles.
        tiles: ['reel', 'untertitel'],
        title: 'Video',
        href: '/video',
        detail: 'Editor',
        keywords: ['video', 'reel', 'tiktok', 'untertitel'],
      },
      {
        tiles: ['ki-schnitt'],
        detail: 'KI-Schnitt',
        keywords: ['ki-schnitt', 'video', 'reel', 'schneiden'],
      },
    ],
  },
  {
    id: 'dokumente',
    title: 'Dokumente',
    columns: 4,
    align: 'center',
    fan: ['tabelle', 'pdf', 'dokument'],
    formats: [
      {
        tiles: ['dokument'],
        detail: 'Text',
        keywords: ['dokument', 'text', 'word', 'brief', 'antrag'],
      },
      { tiles: ['tabelle'], detail: 'Tabelle', keywords: ['tabelle', 'excel'] },
      { tiles: ['praesentation'], keywords: ['präsentation', 'folien', 'powerpoint'] },
      { tiles: ['pdf'], detail: 'PDF', keywords: ['pdf', 'öffnen', 'formular', 'unterschrift'] },
    ],
  },
  {
    id: 'planung',
    title: 'Planung',
    columns: 2,
    align: 'center',
    fan: ['whiteboard', 'board'],
    formats: [
      { tiles: ['board'], detail: 'Board', keywords: ['board', 'aufgaben', 'kanban', 'planung'] },
      {
        tiles: ['whiteboard'],
        detail: 'Whiteboard',
        keywords: ['whiteboard', 'brainstorming', 'planung'],
      },
    ],
  },
  {
    id: 'web',
    title: 'Web & Newsletter',
    columns: 2,
    align: 'end',
    fan: ['web-banner', 'newsletter-header'],
    formats: [
      { tiles: ['newsletter-header'], detail: 'Header', keywords: ['newsletter-header', 'mail'] },
      {
        tiles: ['web-banner'],
        detail: 'Banner',
        keywords: ['website-banner', 'webseite', 'header'],
      },
    ],
  },
];

/** „Für dich", the same for everyone until it follows what the person uses. */
const FOR_YOU: readonly StudioFormatId[] = ['dokument', 'sharepic', 'reel'];

/** An action of the library's header, not a format. */
export const IMPORT_TILE: StudioFormatId = 'import';

/** One format as the page draws it: it links to `href` or, without one, runs `action`. */
export interface PickerFormat {
  id: string;
  title: string;
  ratio: readonly [number, number];
  /** Its drawing; null for a tile this build does not know. */
  drawing: StudioFormat | null;
  href: string | null;
  action: StudioFormatAction | null;
  keywords: readonly string[];
}

export interface PickerGroup {
  id: string;
  title: string;
  detail: string;
  columns: number;
  align: 'start' | 'center' | 'end';
  fan: PickerFormat[];
  formats: PickerFormat[];
}

function toPickerFormat(tile: WorkplaceTile, entry?: FormatEntry): PickerFormat | null {
  const drawing = knownStudioFormat(tile.id);
  const action = drawing?.target.kind === 'action' ? drawing.target.action : null;
  const href = entry?.href ?? (drawing ? studioFormatHref(drawing) : tile.href);
  if (action === null && href === null) return null;
  const title = entry?.title ?? tile.title;
  return {
    id: entry?.tiles[0] ?? tile.id,
    title,
    ratio: tile.ratio,
    drawing,
    href,
    action,
    keywords: entry?.keywords ?? [title.toLowerCase()],
  };
}

export interface FormatPickerModel {
  forYou: PickerFormat[];
  groups: PickerGroup[];
  importTile: PickerFormat | null;
}

/** Sorts the tiles the server sent this person into the groups; a group without any is left out. */
export function buildFormatPicker(tiles: readonly WorkplaceTile[]): FormatPickerModel {
  const byId = new Map(tiles.map((tile) => [tile.id, tile]));
  const placed = new Set<string>([IMPORT_TILE]);

  const groups = FORMAT_GROUPS.map((group): PickerGroup => {
    const formats: PickerFormat[] = [];
    const details: string[] = [];
    for (const entry of group.formats) {
      entry.tiles.forEach((id) => placed.add(id));
      const tile = entry.tiles.map((id) => byId.get(id)).find((t) => t !== undefined);
      const format = tile && toPickerFormat(tile, entry);
      if (!format) continue;
      formats.push(format);
      if (entry.detail) details.push(entry.detail);
    }
    return {
      id: group.id,
      title: group.title,
      detail: details.join(', '),
      columns: Math.min(group.columns, formats.length),
      align: group.align,
      fan: group.fan.flatMap((id) => formats.filter((f) => f.id === id)),
      formats,
    };
  }).filter((group) => group.formats.length > 0);

  // A tile the server sends before this build sorts it still has to be reachable.
  const unsorted = tiles
    .filter((tile) => !placed.has(tile.id))
    .flatMap((tile) => toPickerFormat(tile) ?? []);
  if (unsorted.length > 0) {
    groups.push({
      id: 'weitere',
      title: 'Weitere',
      detail: '',
      columns: Math.min(3, unsorted.length),
      align: 'end',
      fan: unsorted.slice(0, 3),
      formats: unsorted,
    });
  }

  const all = groups.flatMap((group) => group.formats);
  const importTile = byId.get(IMPORT_TILE);
  return {
    forYou: FOR_YOU.flatMap((id) => all.filter((format) => format.id === id)),
    groups,
    importTile: importTile ? toPickerFormat(importTile) : null,
  };
}

/** „PDF öffnen" and „Instagram Story" are typed as the tiles read, so a hyphen counts as a space. */
const normalize = (text: string) => text.trim().toLowerCase().replaceAll('-', ' ');

/** The formats whose search words contain what was typed; none for an empty field. */
export function searchFormats(groups: readonly PickerGroup[], query: string): PickerFormat[] {
  const needle = normalize(query);
  if (!needle) return [];
  return groups
    .flatMap((group) => group.formats)
    .filter((format) => normalize(format.keywords.join(' ')).includes(needle));
}
