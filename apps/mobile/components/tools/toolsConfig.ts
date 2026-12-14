import { toolIconKey, type ToolIconKey } from '@gruenerator/shared/icons';
import { DOKU_URL, NEWSLETTER_SIGNUP_URL } from '@gruenerator/shared/links';
import { Platform } from 'react-native';

import { isVideoEditorSupported } from '../../services/videoEditorSupport';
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

const SCANNER: ToolDef = {
  id: 'scanner',
  title: 'Scanner',
  description: 'Fotos zu Text',
  icon: toolIconKey('scanner'),
  route: '/(focused)/scanner',
};

/**
 * The Studio tools, mirroring web's Studio overview: „Erstellen" on the Tools
 * tab, and the drawer once starred. Sharepics and KI-Bilder are made in
 * the chat, as on web — the Bild-Editor and its tile are gone.
 */
export const STUDIO_TOOLS: ToolDef[] = [
  {
    id: 'reel',
    title: 'Reel',
    description: 'Untertitel für Clips',
    icon: toolIconKey('reel'),
    route: '/(focused)/reel',
  },
  // Web's `studio-videoeditor`, in the WebView; from iOS 26, see `isVideoEditorSupported`.
  ...(isVideoEditorSupported(Platform.OS, Platform.Version)
    ? [
        {
          id: 'videoeditor',
          title: 'Video-Editor',
          description: 'Clips schneiden & gestalten',
          icon: toolIconKey('videoeditor'),
          route: '/(fullscreen)/video-editor',
        } satisfies ToolDef,
      ]
    : []),
  {
    id: 'profilbild',
    title: 'Profilbild',
    description: 'Freistellen, Hintergrund, Sticker',
    icon: toolIconKey('profilbild'),
    route: '/(focused)/profilbild',
  },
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
export const PARTEITAGE_TOOL: ToolDef = {
  id: 'parteitage',
  title: 'Parteitage',
  description: 'Reden ansehen und schneiden',
  icon: toolIconKey('parteitage'),
  route: '/(focused)/parteitage',
};

/**
 * The Tools tab's „Werkzeuge" and „Mehr": Wissen, the Marktplatz, Übersetzer
 * and Scanner, then the Doku and the newsletter as links, like web's Weitere
 * menu. Projekte and the Workplace are tabs of their own. There is no
 * Grüneratoren tile: Projekte is the one place to work in; the
 * `/(focused)/agents` screen stays for the links that open it (all recipes in
 * the composer, all tasks of a project). Scanner has no web tile; it is the one
 * mobile-only tool.
 *
 * Ids are F1 frozen: the favourites store persists them, so they keep their
 * spelling even where the title changed.
 */
export const TOOL_TILES: WorkplaceTool[] = [
  {
    id: 'wissen',
    title: 'Wissen',
    description: 'Recherche & Notebooks',
    icon: toolIconKey('wissen'),
    route: '/(focused)/wissen',
  },
  MARKTPLATZ,
  {
    id: 'uebersetzer',
    title: 'Übersetzer',
    description: 'Texte & Dokumente übersetzen',
    icon: toolIconKey('uebersetzer'),
    route: '/(focused)/uebersetzer',
  },
  SCANNER,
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

/**
 * The tool tiles this person sees. Sites only for instance admins, like
 * KI-Schnitt; the server decides access (`requireSitesAccess`).
 */
export function toolTiles(options: { isAdmin: boolean }): WorkplaceTool[] {
  if (!options.isAdmin) return TOOL_TILES;
  return TOOL_TILES.flatMap((tile) => (tile.id === 'doku' ? [SITES_TILE, tile] : [tile]));
}
