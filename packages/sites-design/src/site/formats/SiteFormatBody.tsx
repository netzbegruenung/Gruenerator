/** @jsxRuntime automatic @jsxImportSource react */
import { type SiteCardFormat, type SiteFormat, type SiteLinksFormat } from '@gruenerator/contracts';

import { CardBild } from './CardBild.js';
import { CardKarte } from './CardKarte.js';
import { CardPlakat } from './CardPlakat.js';
import { type FormatDesignProps } from './FormatPage.js';
import { LinksKacheln } from './LinksKacheln.js';
import { LinksKlar } from './LinksKlar.js';
import { LinksPlakat } from './LinksPlakat.js';

const CARDS = { karte: CardKarte, bild: CardBild, plakat: CardPlakat } satisfies Record<
  SiteCardFormat['design'],
  unknown
>;
const LINK_PAGES = {
  klar: LinksKlar,
  plakat: LinksPlakat,
  kacheln: LinksKacheln,
} satisfies Record<SiteLinksFormat['design'], unknown>;

/** Draws a form's design; the one place that maps `sections.format` to a component. */
export function SiteFormatBody({
  format,
  ...props
}: Omit<FormatDesignProps<SiteFormat['kind']>, 'format'> & { format: SiteFormat }) {
  if (format.kind === 'card') {
    const Card = CARDS[format.design];
    return <Card {...props} format={format} />;
  }
  const LinkPage = LINK_PAGES[format.design];
  return <LinkPage {...props} format={format} />;
}
