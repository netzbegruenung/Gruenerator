import { toolIconKey, type ToolIconKey } from '@gruenerator/shared/icons';
import { DOKU_URL, NEWSLETTER_SIGNUP_URL } from '@gruenerator/shared/links';

import { type AppRoute } from '../../types/routes';

export interface ToolDef {
  id: string;
  title: string;
  description: string;
  /** Shared glyph key — which icon a tool wears is decided in
   *  `@gruenerator/shared/icons`, so web and mobile cannot drift. */
  icon: ToolIconKey;
  route: AppRoute;
}

/** A tool that is a public page outside the app, opened in the in-app browser. */
export interface LinkToolDef {
  id: string;
  title: string;
  description: string;
  icon: ToolIconKey;
  href: string;
}

export type WorkplaceTool = ToolDef | LinkToolDef;

export const isLinkTool = (tool: WorkplaceTool): tool is LinkToolDef => 'href' in tool;

/** Agents, Rezepte, Vorlagen, Sticker und Hintergründe zum Holen (web: `tool-marktplatz`). */
const MARKTPLATZ: ToolDef = {
  id: 'marktplatz',
  title: 'Marktplatz',
  description: 'Agents, Rezepte, Vorlagen & Sticker',
  icon: toolIconKey('marktplatz'),
  route: '/(focused)/marktplatz',
};

/**
 * The Studio tool that is not a format: the Workplace lists it after its
 * format strip (Sticker & Hintergründe). Reel (Auto-Untertitel), the Video-Editor
 * and Profilbild are format tiles there. Tools keeps only what the Workplace
 * does not start: Parteitage, for admins.
 */
export const WORKPLACE_TOOLS: ToolDef[] = [
  {
    id: 'sticker',
    title: 'Sticker & Hintergründe',
    description: 'Sticker erstellen & teilen',
    icon: toolIconKey('sticker'),
    route: '/(focused)/sticker',
  },
];

/**
 * Speeches of a party convention (web: `parteitage`). Admin-only like on web,
 * so it is not in the static list: `useStudioTools` adds it.
 */
/**
 * Projekte and the Workplace as Tools tiles: they are tabs by default, and a
 * person who pins a tool in their place still finds them here.
 */
export const PLACE_TILES: ToolDef[] = [
  {
    id: 'projekte',
    title: 'Projekte',
    description: 'Projekte, Notebooks & Rezepte',
    icon: toolIconKey('projekte'),
    route: '/projekte',
  },
  {
    id: 'studio',
    title: 'Workplace',
    description: 'Designs, Dokumente & Videos',
    icon: toolIconKey('studio'),
    route: '/studio',
  },
];

export const PARTEITAGE_TOOL: ToolDef = {
  id: 'parteitage',
  title: 'Parteitage',
  description: 'Reden ansehen und schneiden',
  icon: toolIconKey('parteitage'),
  route: '/(focused)/parteitage',
};

/**
 * The Tools tab's „Werkzeuge" and „Mehr": the Marktplatz and the Übersetzer, then the Doku and the newsletter as links, like web's Weitere
 * menu. Projekte and the Workplace are tabs of their own. There is no
 * Grüneratoren tile: Projekte is the one place to work in; the
 * `/(focused)/agents` screen stays for the links that open it (all recipes in
 * the composer, all tasks of a project). The Scanner is gone (12/2026), and
 * Wissen too: its notebooks live on Projekte.
 *
 * Ids are F1 frozen: the favourites store persists them, so they keep their
 * spelling even where the title changed.
 */
export const TOOL_TILES: WorkplaceTool[] = [
  MARKTPLATZ,
  {
    id: 'uebersetzer',
    title: 'Übersetzer',
    description: 'Texte & Dokumente übersetzen',
    icon: toolIconKey('uebersetzer'),
    route: '/(focused)/uebersetzer',
  },
  {
    id: 'doku',
    title: 'Doku',
    description: 'Anleitungen & Hilfe',
    icon: toolIconKey('doku'),
    href: DOKU_URL,
  },
  {
    id: 'newsletter',
    title: 'Newsletter',
    description: 'Updates abonnieren',
    icon: toolIconKey('newsletter'),
    href: NEWSLETTER_SIGNUP_URL,
  },
];

/** Sites, the candidate-site builder: the web editor in the web viewer. */
const SITES_TILE: ToolDef = {
  id: 'sites',
  title: 'Sites',
  description: 'Website für deine Kandidatur',
  icon: toolIconKey('sites'),
  route: '/(focused)/sites',
};

/** „Wann können alle?“ (web: `/meetings/termine`), admin-only like there (`SCHEDULE_POLLS_ADMIN_ONLY`). */
const TERMINUMFRAGEN_TILE: ToolDef = {
  id: 'terminumfragen',
  title: 'Terminumfragen',
  description: 'Herausfinden, wann alle können',
  icon: toolIconKey('terminumfragen'),
  route: '/(focused)/terminumfragen',
};

/**
 * The tool tiles this person sees. Terminumfragen and Sites only for instance admins,
 * like KI-Schnitt; the server decides access.
 */
export function toolTiles(options: { isAdmin: boolean }): WorkplaceTool[] {
  if (!options.isAdmin) return TOOL_TILES;
  return TOOL_TILES.flatMap((tile) =>
    tile.id === 'doku' ? [TERMINUMFRAGEN_TILE, SITES_TILE, tile] : [tile]
  );
}
