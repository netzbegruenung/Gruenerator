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

/**
 * The Grünerator's formats beyond the editor's three built-ins (`post-portrait`,
 * `profile-square`, `slide-16-9`): `post-portrait-tall`, `story-portrait` and
 * the 14 `print-*` formats. Their ids are stored with documents and written by the sharepic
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

export function registerGrueneFormats(): void {
  // „Sharepics 3:4“ stays where it was in the picker: right after the 4:5 posts.
  registerCanvasFormatGroups([
    ...LEGACY_CANVAS_FORMAT_GROUPS.map((group) =>
      group.id === 'sharepic-tall'
        ? { ...group, order: CANVAS_FORMAT_GROUP_ORDER.post + 50 }
        : group
    ),
    { id: 'story', label: 'Storys 9:16', order: CANVAS_FORMAT_GROUP_ORDER.post + 60 },
  ]);
  registerCanvasFormats([...LEGACY_CANVAS_FORMATS, STORY_FORMAT]);
}
