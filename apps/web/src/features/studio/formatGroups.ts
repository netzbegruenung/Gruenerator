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

/** Also takes in the tiles this build does not know. */
const MORE_GROUP = 'weitere';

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
        keywords: ['instagram-beitrag', 'insta', 'post', 'sharepic', 'social'],
      },
      {
        tiles: ['story'],
        keywords: ['instagram-story', 'insta', 'sharepic', 'social'],
      },
      { tiles: ['quadrat'], keywords: ['facebook-beitrag', 'post', 'sharepic', 'social'] },
      { tiles: ['post-landscape'], keywords: ['linkedin-beitrag', 'post', 'sharepic', 'social'] },
      { tiles: ['cover-wide'], keywords: ['titelbild', 'cover', 'header', 'profil', 'social'] },
    ],
  },
  {
    id: 'profil',
    title: 'Profilbild & Sticker',
    columns: 2,
    align: 'center',
    fan: ['sticker', 'profilbild'],
    formats: [
      {
        tiles: ['profilbild'],
        keywords: ['profilbild', 'avatar', 'porträt', 'foto', 'freistellen'],
      },
      { tiles: ['sticker'], keywords: ['sticker', 'aufkleber'] },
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
        keywords: ['video', 'reel', 'tiktok', 'untertitel'],
      },
      {
        tiles: ['ki-schnitt'],
        keywords: ['ki-schnitt', 'video', 'reel', 'schneiden'],
      },
    ],
  },
  {
    id: 'office',
    title: 'Office',
    columns: 3,
    align: 'center',
    fan: ['tabelle', 'board', 'dokument'],
    formats: [
      { tiles: ['dokument'], keywords: ['dokument', 'text', 'word', 'brief', 'antrag'] },
      { tiles: ['tabelle'], keywords: ['tabelle', 'excel'] },
      { tiles: ['praesentation'], keywords: ['präsentation', 'folien', 'powerpoint'] },
      { tiles: ['pdf'], keywords: ['pdf', 'öffnen', 'formular', 'unterschrift'] },
      { tiles: ['board'], keywords: ['board', 'aufgaben', 'kanban', 'planung'] },
      { tiles: ['whiteboard'], keywords: ['whiteboard', 'brainstorming', 'planung'] },
    ],
  },
  {
    id: 'print',
    title: 'Print',
    columns: 3,
    align: 'end',
    fan: ['flyer', 'visitenkarte', 'plakat'],
    formats: [
      { tiles: ['visitenkarte'], keywords: ['visitenkarte', 'druck', 'print'] },
      { tiles: ['plakat'], keywords: ['plakat', 'poster', 'druck', 'print'] },
      { tiles: ['flyer'], keywords: ['flyer', 'faltblatt', 'druck', 'print'] },
    ],
  },
  {
    id: 'website',
    title: 'Website',
    columns: 1,
    align: 'end',
    fan: ['website'],
    formats: [{ tiles: ['website'], keywords: ['website', 'webseite', 'homepage', 'sites'] }],
  },
  {
    id: MORE_GROUP,
    title: 'Weitere',
    columns: 2,
    align: 'end',
    fan: ['web-banner', 'newsletter-header'],
    formats: [
      { tiles: ['newsletter-header'], keywords: ['newsletter-header', 'mail'] },
      {
        tiles: ['web-banner'],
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

  const sorted = FORMAT_GROUPS.map((group) => {
    const formats: PickerFormat[] = [];
    for (const entry of group.formats) {
      entry.tiles.forEach((id) => placed.add(id));
      const tile = entry.tiles.map((id) => byId.get(id)).find((t) => t !== undefined);
      const format = tile && toPickerFormat(tile, entry);
      if (format) formats.push(format);
    }
    return { group, formats };
  });
  // A tile the server sends before this build sorts it still has to be reachable.
  const unsorted = tiles
    .filter((tile) => !placed.has(tile.id))
    .flatMap((tile) => toPickerFormat(tile) ?? []);

  const groups = sorted.flatMap(({ group, formats: own }): PickerGroup[] => {
    const formats = group.id === MORE_GROUP ? [...own, ...unsorted] : own;
    if (formats.length === 0) return [];
    const fan = group.fan.flatMap((id) => formats.filter((f) => f.id === id));
    return [
      {
        id: group.id,
        title: group.title,
        columns: Math.min(
          unsorted.length > 0 && group.id === MORE_GROUP ? 3 : group.columns,
          formats.length
        ),
        align: group.align,
        fan: fan.length > 0 ? fan : formats.slice(0, 3),
        formats,
      },
    ];
  });

  // A group with one format stands open as that format already, so „Für dich" does not repeat it.
  const folded = groups.filter((g) => g.formats.length > 1).flatMap((g) => g.formats);
  const importTile = byId.get(IMPORT_TILE);
  return {
    forYou: FOR_YOU.flatMap((id) => folded.filter((format) => format.id === id)),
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
