/**
 * Which glyph each navigable tool wears, as a platform-neutral key.
 *
 * The same split the settings catalog and the Agentura shelves use: identity is
 * shared, rendering is not. Web draws these with `react-icons`, mobile with the
 * mirrored SVG paths in `components/icons/WebMirrorIcons.tsx` — but *which*
 * glyph a tool gets is one decision, and it belongs in one file.
 *
 * It was three files before this: web's `toolRegistry` said the Agentura wears a
 * spy, web's `icons.ts` navigation map said Projekte wears a user group, and
 * mobile's `toolsConfig` independently named Ionicons look-alikes. The mobile
 * drawer accordingly showed a pair of silhouettes where web shows a spy — nobody
 * had decided that, the two lists had simply never been the same list.
 *
 * Keys name the glyph, not the tool, so two tools can share one and the mapping
 * below stays the only place a tool's icon is chosen.
 */
export type ToolIconKey =
  | 'spy'
  | 'userGroup'
  | 'scan'
  | 'paintBrush'
  | 'magic'
  | 'imageSquare'
  | 'videoCamera'
  | 'filmSlate'
  | 'book'
  | 'userCircle'
  | 'sticker'
  | 'translate'
  | 'newspaper'
  | 'bookOpen'
  | 'storefront'
  | 'globe'
  | 'calendarCheck'
  | 'wrench';

/**
 * Tool id → glyph. Ids are the shared ones (F1-frozen on mobile, where
 * `useToolFavoritesStore` persists them).
 */
export const TOOL_ICON_KEYS = {
  agents: 'spy',
  marktplatz: 'storefront',
  projekte: 'userGroup',
  scanner: 'scan',
  vorlagen: 'paintBrush',
  // Web's Studio tile wears the Sharepic glyph (`workplaceToolsConfig`, id `canvas`).
  studio: 'imageSquare',
  'ki-bildgenerierung': 'magic',
  sharepic: 'imageSquare',
  reel: 'videoCamera',
  videoeditor: 'filmSlate',
  // Reden eines Parteitags; web zeigt dasselbe Reel-Symbol.
  parteitage: 'videoCamera',
  wissen: 'book',
  profilbild: 'userCircle',
  sticker: 'sticker',
  uebersetzer: 'translate',
  newsletter: 'newspaper',
  doku: 'bookOpen',
  // Web's toolRegistry wears PiGlobe on „Sites“.
  sites: 'globe',
  terminumfragen: 'calendarCheck',
  // Not a tool: the „Weitere" tile that opens the rest (web's `navigation.tools`).
  weitere: 'wrench',
} as const satisfies Record<string, ToolIconKey>;

export type ToolIconId = keyof typeof TOOL_ICON_KEYS;

export function toolIconKey(id: ToolIconId): ToolIconKey {
  return TOOL_ICON_KEYS[id];
}
