import { type MediathekFilter } from '@gruenerator/contracts';

import { STUDIO_FORMATS, type StudioCanvasFormat } from './formats.js';

/**
 * The type filter of „Deine Inhalte" in the Workplace, web and app. Videos
 * include the Reels. The office kinds need a list asked with `office=1`, which
 * both clients send.
 */
export const STUDIO_LIBRARY_FILTERS = [
  { id: 'all', label: 'Alle' },
  { id: 'design', label: 'Designs' },
  { id: 'doc', label: 'Dokumente' },
  { id: 'sheet', label: 'Tabellen' },
  { id: 'pres', label: 'Präsentationen' },
  { id: 'board', label: 'Boards' },
  { id: 'video', label: 'Videos' },
  { id: 'sharepic', label: 'Sharepics' },
  { id: 'ki', label: 'KI-Bilder' },
  { id: 'upload', label: 'Uploads' },
  { id: 'audio', label: 'Audio' },
] as const satisfies readonly { id: MediathekFilter; label: string }[];

/** The formats a design can be narrowed to: the canvas tiles of the format strip. */
export const DESIGN_FORMAT_OPTIONS: readonly { format: StudioCanvasFormat; label: string }[] =
  STUDIO_FORMATS.flatMap((format) =>
    format.target.kind === 'canvas'
      ? [{ format: format.target.format, label: `${format.title} · ${format.detail}` }]
      : []
  );
