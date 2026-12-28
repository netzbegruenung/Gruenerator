import {
  type SiteGroundBlock,
  type SiteBlockBackground,
  type SiteFormat,
  type SiteVariant,
  type SupportedLocale,
} from '@gruenerator/contracts';

import {
  backgroundGround,
  blockGrounds,
  HEADER_GROUND,
  sectionGround,
  type SiteGround,
} from './grounds.js';

interface Palette {
  paper: string;
  surface: string;
  tint: string;
  deep: string;
  deeper: string;
  vivid: string;
  scrim: string;
  /** Headings on the light grounds. */
  heading: string;
  /** The action on the dark grounds. */
  highlight: string;
  /** Text on the vivid ground. */
  vividInk: string;
}

// Mirrors the --site-palette-* values in styles/tokens.css; swatches.vitest.ts reads the CSS and
// fails when the two drift apart.
const PALETTES: Record<SupportedLocale, Palette> = {
  'de-DE': {
    paper: '#ffffff',
    surface: '#f5f1e9',
    tint: '#ffffff',
    deep: '#005538',
    deeper: '#00261a',
    vivid: '#00cc4f',
    scrim: '#00261a',
    heading: '#005538',
    highlight: '#beff60',
    vividInk: '#00261a',
  },
  'de-AT': {
    paper: '#ffffff',
    surface: '#ffffff',
    // tokens.css mixes it: color-mix(in srgb, #56af31 15%, #ffffff).
    tint: '#e6f3e0',
    deep: '#257639',
    deeper: '#1b6630',
    vivid: '#56af31',
    scrim: '#1b6630',
    heading: '#257639',
    highlight: '#fcec00',
    vividInk: '#000000',
  },
};

export const SWATCH_PALETTES = PALETTES;

/** A photo ground shows the image under its scrim; the swatch takes the scrim colour. */
function groundColour(palette: Palette, ground: SiteGround): string {
  return ground === 'photo' ? palette.scrim : palette[ground];
}

export interface PreviewBand {
  key: string;
  ground: SiteGround;
  colour: string;
  /** Heading colour on this ground, as `[data-ground]` in tokens.css sets it. */
  heading: string;
  /** Button colour and its text on this ground. */
  action: string;
  actionInk: string;
}

/** The heading and button colours each ground carries in tokens.css. */
function groundInk(
  palette: Palette,
  ground: SiteGround
): Omit<PreviewBand, 'key' | 'ground' | 'colour'> {
  if (ground === 'vivid') {
    return { heading: palette.vividInk, action: palette.deep, actionInk: palette.paper };
  }
  if (ground === 'deep' || ground === 'deeper' || ground === 'photo') {
    const actionInk = ground === 'deeper' ? palette.deeper : palette.deep;
    return { heading: palette.paper, action: palette.highlight, actionInk };
  }
  return { heading: palette.heading, action: palette.deep, actionInk: palette.paper };
}

/**
 * The page in miniature: one band per part from top to bottom (header, each shown block, footer),
 * painted as the page paints them in this variant. Keyed by block id, so a list keeps its rows.
 */
export function variantPreview(
  blocks: readonly SiteGroundBlock[],
  variant: SiteVariant,
  locale: SupportedLocale
): PreviewBand[] {
  const palette = PALETTES[locale];
  const grounds = blockGrounds(blocks, variant, locale);
  const band = (key: string, ground: SiteGround): PreviewBand => ({
    key,
    ground,
    colour: groundColour(palette, ground),
    ...groundInk(palette, ground),
  });
  return [
    band('header', HEADER_GROUND),
    ...blocks
      .filter((block) => !block.hidden)
      .map((block) => band(block.id, grounds.get(block.id) ?? 'paper')),
    band('footer', sectionGround(variant, 'footer', locale)),
  ];
}

/** The colour a chosen block background paints in this country, for the editor's swatch. */
export function backgroundSwatch(background: SiteBlockBackground, locale: SupportedLocale): string {
  return PALETTES[locale][backgroundGround(background, locale)];
}

const WEBSITE_VARIANT_LABELS: Record<SiteVariant, string> = {
  dunkel: 'Dunkel',
  hell: 'Hell',
  leuchtend: 'Leuchtend',
};

interface Swatch {
  colour: string;
  heading: string;
  action: string;
}

type LinkColours = Record<'klar' | 'plakat', Record<SiteVariant, Swatch & { label: string }>>;

/** The grounds of the link pages that offer colours; mirrors `[data-format-tone]` in tokens.css. */
const SAND = { colour: '#f5f1e9', heading: '#1a332a', action: '#316049' };
const TANNE = { colour: '#1a332a', heading: '#ffffff', action: '#b1e0c9' };
const EUKALYPTUS = { colour: '#445f54', heading: '#ffffff', action: '#1a332a' };
const GRUEN = { colour: '#316049', heading: '#ffffff', action: '#f5f1e9' };

const AT_SAND = { colour: '#e6f3e0', heading: '#1b6630', action: '#257639' };
const AT_TANNE = { colour: '#1b6630', heading: '#ffffff', action: '#fcec00' };
const AT_EUKALYPTUS = { colour: '#56af31', heading: '#000000', action: '#1b6630' };
const AT_GRUEN = { colour: '#257639', heading: '#ffffff', action: '#fcec00' };

const LINK_COLOURS: Record<SupportedLocale, LinkColours> = {
  'de-DE': {
    klar: {
      hell: { label: 'Sand', ...SAND },
      leuchtend: { label: 'Eukalyptus', ...EUKALYPTUS },
      dunkel: { label: 'Tanne', ...TANNE },
    },
    plakat: {
      hell: { label: 'Sand', ...SAND },
      leuchtend: { label: 'Grün', ...GRUEN },
      dunkel: { label: 'Nacht', ...TANNE },
    },
  },
  'de-AT': {
    klar: {
      hell: { label: 'Hell', ...AT_SAND },
      leuchtend: { label: 'Hellgrün', ...AT_EUKALYPTUS },
      dunkel: { label: 'Dunkelgrün', ...AT_TANNE },
    },
    plakat: {
      hell: { label: 'Hell', ...AT_SAND },
      leuchtend: { label: 'Grün', ...AT_GRUEN },
      dunkel: { label: 'Dunkelgrün', ...AT_TANNE },
    },
  },
};

const linkColours = (format: SiteFormat, locale: SupportedLocale) =>
  format.kind === 'links' && format.design !== 'kacheln'
    ? LINK_COLOURS[locale][format.design]
    : null;

/** What the colour choice calls each variant; null where a form has no colour choice. */
export function formatVariantLabels(
  format: SiteFormat | null,
  locale: SupportedLocale
): Record<SiteVariant, string> | null {
  if (!format) return WEBSITE_VARIANT_LABELS;
  const colours = linkColours(format, locale);
  return colours
    ? {
        hell: colours.hell.label,
        leuchtend: colours.leuchtend.label,
        dunkel: colours.dunkel.label,
      }
    : null;
}

/** Ground, heading and button colour of a variant of a form; null where it has no colours. */
export function formatVariantSwatch(
  format: SiteFormat,
  variant: SiteVariant,
  locale: SupportedLocale
): Swatch | null {
  const look = linkColours(format, locale)?.[variant];
  return look ? { colour: look.colour, heading: look.heading, action: look.action } : null;
}
