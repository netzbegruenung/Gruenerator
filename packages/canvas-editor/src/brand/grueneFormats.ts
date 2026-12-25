import {
  CANVAS_FORMAT_GROUP_ORDER,
  registerCanvasFormatGroups,
  registerCanvasFormats,
  type CanvasFormat,
} from '@ggraphic/editor/host';
import {
  LEGACY_CANVAS_FORMAT_GROUPS,
  LEGACY_CANVAS_FORMATS,
} from '@ggraphic/editor/internal/formats/legacyCatalog';
import { WIDE_FORMATS, wideFormatIdSchema } from '@gruenerator/contracts';

/**
 * The Grünerator's formats beyond the editor's three built-ins (`post-portrait`,
 * `profile-square`, `slide-16-9`): `post-portrait-tall`, `story-portrait`, the
 * wide web sizes and the 21 `print-*` formats. Their ids are stored with documents and written by the sharepic
 * creator (F0), so every process that opens, composes or renders a design
 * registers them before the first lookup. Unregistered, a print id is refused
 * and `post-portrait-tall` quietly renders as 4:5.
 *
 * The list is still the editor's deprecated legacy catalogue, byte for byte the
 * definitions before ggraphic alpha.2; it moves into this repository before
 * that catalogue goes (D2f).
 */
/**
 * The story sheet: as wide as the posts, so the sharepic composer lays out on
 * it unchanged. Only „Leere Seite" follows it, like 3:4.
 */
const STORY_FORMAT: CanvasFormat = {
  id: 'story-portrait',
  label: 'Story 9:16',
  description: '1080 × 1920 · 9:16 · Instagram, Facebook',
  group: 'story',
  category: 'digital',
  width: 1080,
  height: 1920,
  dpi: 72,
  iconKey: 'portrait',
  defaultExport: 'png',
  exportable: ['png', 'jpeg'],
  print: null,
};

const PRINT_BLEED_MM = 3;

/**
 * A one-sided print format, sized like the legacy catalogue's (long side 2000 px
 * including bleed; its `printFormat` helper is not exported).
 */
function printFormat(
  id: string,
  name: string,
  trimMm: { w: number; h: number },
  safeMm: number,
  exportDpi: number
): CanvasFormat {
  const pxPerMm = 2000 / (Math.max(trimMm.w, trimMm.h) + 2 * PRINT_BLEED_MM);
  return {
    id,
    label: `${name} · ${trimMm.w} × ${trimMm.h} mm`,
    description: `${trimMm.w} × ${trimMm.h} mm · ${PRINT_BLEED_MM} mm Beschnitt · einseitig`,
    group: 'print',
    category: 'print',
    width: Math.round((trimMm.w + 2 * PRINT_BLEED_MM) * pxPerMm),
    height: Math.round((trimMm.h + 2 * PRINT_BLEED_MM) * pxPerMm),
    dpi: exportDpi,
    iconKey: trimMm.w > trimMm.h ? 'landscape' : 'portrait',
    defaultExport: 'pdf',
    exportable: ['pdf', 'png'],
    print: {
      trimMm,
      bleedMm: PRINT_BLEED_MM,
      safeMm,
      exportDpi,
      pageCount: 1,
      imprint: 'every-page',
    },
  };
}

/**
 * The A series beyond the catalogue's A4/A3/A1, so every size from A5 to A0
 * comes in both orientations. One ratio (√2), so the poster layouts, which
 * measure from the short side, compose on each unchanged. A2 and up print at
 * the large-format 150 dpi, like A1.
 */
const A_SERIES_FORMATS: CanvasFormat[] = [
  printFormat('print-a5-hoch', 'Handzettel A5 hoch', { w: 148, h: 210 }, 4, 300),
  printFormat('print-a5-quer', 'Handzettel A5 quer', { w: 210, h: 148 }, 4, 300),
  printFormat('print-a4-quer', 'Plakat A4 quer', { w: 297, h: 210 }, 4, 300),
  printFormat('print-a2-hoch', 'Plakat A2 hoch', { w: 420, h: 594 }, 10, 150),
  printFormat('print-a2-quer', 'Plakat A2 quer', { w: 594, h: 420 }, 10, 150),
  printFormat('print-a0-hoch', 'Plakat A0 hoch', { w: 841, h: 1189 }, 10, 150),
  printFormat('print-a0-quer', 'Plakat A0 quer', { w: 1189, h: 841 }, 10, 150),
];

/** The wide web sizes (`WIDE_FORMATS`): only „Leere Seite" lays out on them. */
const WIDE_CANVAS_FORMATS: CanvasFormat[] = wideFormatIdSchema.options.map((id) => {
  const { label, use, width, height } = WIDE_FORMATS[id];
  return {
    id,
    label,
    description: `${width} × ${height} · ${use}`,
    group: 'banner',
    category: 'digital',
    width,
    height,
    dpi: 72,
    iconKey: 'landscape',
    defaultExport: 'png',
    exportable: ['png', 'jpeg'],
    print: null,
  };
});

export function registerGrueneFormats(): void {
  // „Sharepics 3:4“ stays where it was in the picker: right after the 4:5 posts.
  registerCanvasFormatGroups([
    ...LEGACY_CANVAS_FORMAT_GROUPS.map((group) =>
      group.id === 'sharepic-tall'
        ? { ...group, order: CANVAS_FORMAT_GROUP_ORDER.post + 50 }
        : group
    ),
    { id: 'story', label: 'Storys 9:16', order: CANVAS_FORMAT_GROUP_ORDER.post + 60 },
    { id: 'banner', label: 'Banner & Header', order: CANVAS_FORMAT_GROUP_ORDER.slides + 50 },
  ]);
  registerCanvasFormats([
    ...LEGACY_CANVAS_FORMATS,
    ...A_SERIES_FORMATS,
    STORY_FORMAT,
    ...WIDE_CANVAS_FORMATS,
  ]);
}
