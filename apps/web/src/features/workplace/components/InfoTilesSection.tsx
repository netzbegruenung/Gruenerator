import { DOKU_URL, MCP_GUIDE_URL } from '@gruenerator/shared/links';

import {
  BookIllustration,
  ExchangeIllustration,
  PadlockIllustration,
  PhoneIllustration,
  WindTurbineIllustration,
} from '../../../components/common/IllustratedTile';

import { type ToolCard, ToolCardsSection } from './ArbeitenSections';

/** Five hues, none shared with a neighbour; the picture plays on hover and focus. */
const TILES: ToolCard[] = [
  {
    id: 'info-doku',
    title: 'Dokumentation',
    theme: 'docs',
    href: DOKU_URL,
    visual: <BookIllustration />,
  },
  {
    id: 'info-transparenz',
    title: 'Transparenz',
    theme: 'boards',
    path: '/transparenz',
    visual: <WindTurbineIllustration />,
  },
  {
    id: 'info-apps',
    title: 'Apps',
    theme: 'voice',
    path: '/apps',
    visual: <PhoneIllustration />,
  },
  {
    id: 'info-mcp',
    title: 'MCP-Server',
    theme: 'canvas-ki',
    href: MCP_GUIDE_URL,
    visual: <ExchangeIllustration />,
  },
  {
    id: 'info-datenschutz',
    title: 'Datenschutz',
    theme: 'projekte',
    path: '/datenschutz',
    visual: <PadlockIllustration />,
  },
];

/** Where the Grünerator explains itself: docs, transparency, apps, MCP and privacy. */
export function InfoTilesSection() {
  return (
    <ToolCardsSection
      title="Alles Weitere"
      tools={TILES}
      gridClassName="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5 lg:gap-4"
    />
  );
}
