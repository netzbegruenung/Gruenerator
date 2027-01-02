/**
 * Single source of truth for the app's tool identity: which tools exist, their
 * canonical id/title/route/icon, and which surfaces each serves (Arbeiten tile,
 * /office create strip, "Weitere" menu, global-search catalog, sidebar
 * favourites, colour theme). A rename starts HERE.
 *
 * Derived views:
 *   - sidebarFavouritesConfig.ts, toolTheme.ts (key union) and
 *     sidebarFavouritesStore.ts (legacy aliases) derive from this file at
 *     runtime / at the type level.
 *   - workplaceToolsConfig.ts and toolCatalog.ts are LITERAL MIRRORS: the docs
 *     generators (documentation/scripts/generate-ui-labels.mjs and
 *     generate-tool-catalog.mjs) AST-parse those files and require plain array
 *     literals, so their values cannot be computed from here. Each mirror is
 *     locked to the registry twice: `satisfies` pins every literal id to a
 *     registry id at compile time, and toolRegistry.vitest.ts asserts the
 *     mirrors deep-equal the derived arrays below. After a registry edit, the
 *     typecheck/tests point at every mirror literal still carrying old values.
 */
import { type InstanceChannel } from '@gruenerator/shared/instances';

import { getIcon, type ActionIconName, type IconType, type NavigationIconName } from './icons';
import { MCP_GUIDE_URL, NEWSLETTER_SIGNUP_URL } from './newsletter';

import { PiGlobe, RiSpyLine } from '@/config/shellIcons.generated';

/** Icon reference resolved through config/icons.ts; `component` is the escape
 * hatch for icons without a registry entry (Agentura's RiSpyLine). */
export type ToolIconRef =
  { navigation: NavigationIconName } | { actions: ActionIconName } | { component: IconType };

/** What an office-suite tile does when clicked: create a blank resource, or open
 * the template gallery. */
export type OfficeCreateKind = 'doc' | 'board' | 'sheet' | 'pres' | 'gallery';

/** Which tile strip a tool's colored tile lives in: the Arbeiten tab's
 * area/organise rows or the /studio landing strip (`studio`). */
export type WorkplaceTileGroup = 'bereiche' | 'organisieren' | 'studio';

/** Who sees a tool. Omitted means `'all'`. */
export type ToolAudience = 'de-DE' | 'de-AT' | 'all';

export interface ToolDefinition {
  id: string;
  title: string;
  /** Internal route. Mutually exclusive with `href`. */
  path?: string;
  /** External URL (opened in a new tab). Mutually exclusive with `path`. */
  href?: string;
  /** Restricts the tool to one country's users (matched against the user locale). */
  audience?: ToolAudience;
  icon: ToolIconRef;
  /** Colored tile on the Arbeiten tab or the /studio landing page; `badge` sits top-right (e.g. „Neu"). */
  tile?: { group: WorkplaceTileGroup; description: string; badge?: string };
  /** Row inside the "Weitere" dropdown tile (the single menu, `menuRoot` below). */
  menuItem?: {
    description: string;
    /** Points elsewhere than `path` (the tool moved); such a row is not pinnable. */
    path?: string;
  };
  /** The "Weitere" dropdown tile itself. */
  menuRoot?: { description: string };
  /** Global-search catalog entry. */
  search?: {
    /** Catalog id when it differs from the tool id (historic `tool-*` prefix). */
    id?: string;
    /** Title override when the search entry is worded differently. */
    title?: string;
    subtitle: string;
    keywords: readonly string[];
    /** Icon override when the catalog shows a different icon than the tile. */
    icon?: ToolIconRef;
    channel?: InstanceChannel;
  };
  /** Default sidebar-favourites entry, optionally retitled for the sidebar. */
  favourite?: true | { title: string };
  /** Has an entry in TOOL_THEME under its own id. */
  theme?: true;
}

// Within each surface, order follows this array (favourites, tile strips, menu
// rows all read top to bottom). The search catalog and the "Weitere" menu keep
// their own order (SEARCH_ORDER / MENU_ORDER below).
const TOOLS = [
  {
    // The Workplace: Studio and Office on one page since 12/2026. Id `canvas` and
    // search id `tool-studio` are F1 (pinned favourites, search history); the
    // former `office` entry is an alias onto it (LEGACY_TOOL_ID_ALIASES). Its
    // synonyms live on here so "excel" or "kanban" still finds the page.
    id: 'canvas',
    title: 'Workplace',
    path: '/workplace',
    icon: { navigation: 'workplace' },
    tile: { group: 'bereiche', description: 'Designs, Dokumente, Boards & Videos' },
    search: {
      id: 'tool-studio',
      subtitle: 'Sharepics, Dokumente, Tabellen, Boards & Videos',
      keywords: [
        'workplace',
        'studio',
        'sharepic',
        'bild',
        'grafik',
        'design',
        'poster',
        'kachel',
        'office',
        'docs',
        'dokumente',
        'dokument',
        'text',
        'schreiben',
        'brief',
        'antrag',
        'boards',
        'board',
        'kanban',
        'planen',
        'aufgaben',
        'todo',
        'tabellen',
        'tabelle',
        'sheet',
        'excel',
        'kalkulation',
        'budget',
        'daten',
        'praesentationen',
        'praesentation',
        'praesi',
        'folien',
        'slides',
        'vortrag',
        'pitch',
        'deck',
      ],
    },
    favourite: true,
    theme: true,
  },
  {
    // Id `wissen` ist F1 (angeheftete Favoriten); die Seite /wissen gibt es
    // nicht mehr, Notebooks liegen im Marktplatz.
    id: 'wissen',
    title: 'Notebooks',
    path: '/marktplatz?art=notebooks',
    icon: { navigation: 'notebooks' },
    tile: { group: 'bereiche', description: 'Programme & Beschlüsse befragen' },
    favourite: true,
    theme: true,
  },
  {
    id: 'agents',
    title: 'Grüneratoren',
    path: '/grueneratoren',
    icon: { component: RiSpyLine },
    search: {
      // F1: the id predates the overview (it named the Agentura); the shop is `tool-marktplatz` now.
      id: 'tool-agentura',
      subtitle: 'Deine Agents, Rezepte und Aufgaben',
      icon: { navigation: 'desk' },
      keywords: ['agent', 'agenten', 'grünerator', 'grueneratoren', 'skills', 'ki'],
    },
    theme: true,
  },
  {
    id: 'marktplatz',
    title: 'Marktplatz',
    path: '/marktplatz',
    icon: { navigation: 'marktplatz' },
    tile: {
      group: 'organisieren',
      description: 'Agents, Rezepte & Vorlagen entdecken',
      badge: 'Neu',
    },
    search: {
      id: 'tool-marktplatz',
      subtitle: 'Agents, Rezepte, Vorlagen und Sticker entdecken',
      keywords: ['marktplatz', 'agentura', 'shop', 'entdecken', 'öffentlich', 'community'],
    },
    theme: true,
  },
  {
    id: 'projekte',
    title: 'Projekte',
    path: '/projekte',
    icon: { navigation: 'projekte' },
    tile: { group: 'organisieren', description: 'Chats & Inhalte bündeln' },
    search: {
      id: 'tool-projekte',
      subtitle: 'Chats & Inhalte bündeln, Zusammenarbeit im Team',
      keywords: [
        'projekte',
        'projekt',
        'spaces',
        'space',
        'gruppen',
        'gruppe',
        'team',
        'organisation',
        'zusammenarbeit',
      ],
    },
    favourite: true,
    theme: true,
  },
  {
    id: 'sites',
    title: 'Sites',
    path: '/sites',
    icon: { component: PiGlobe },
    search: {
      id: 'tool-sites',
      subtitle: 'Eigene Website für Kandidat*innen erstellen',
      keywords: ['sites', 'website', 'webseite', 'homepage', 'kandidatur', 'kandidat', 'seite'],
    },
  },
  {
    id: 'suche',
    title: 'Suche',
    path: '/suche',
    icon: { navigation: 'suche' },
    search: {
      id: 'tool-suche',
      title: 'Websuche',
      subtitle: 'Recherche im Netz',
      keywords: ['suche', 'websuche', 'recherche', 'search', 'internet'],
    },
    favourite: true,
  },
  {
    id: 'weitere',
    title: 'Weitere',
    icon: { navigation: 'tools' },
    menuRoot: { description: 'Mehr Werkzeuge' },
    theme: true,
  },
  {
    id: 'scanner',
    title: 'Scanner',
    path: '/scanner',
    icon: { navigation: 'scanner' },
    menuItem: { description: 'Fotos & Scans zu Text' },
    search: {
      id: 'tool-scanner',
      subtitle: 'Fotos & Scans in Text umwandeln',
      keywords: ['scanner', 'scan', 'ocr', 'text', 'digitalisieren', 'foto', 'dokument'],
    },
    favourite: true,
  },
  {
    id: 'zeichenzaehler',
    title: 'Zeichenzähler',
    path: '/zeichenzaehler',
    icon: { navigation: 'zeichenzaehler' },
    menuItem: { description: 'Wörter zählen' },
    search: {
      id: 'tool-zeichenzaehler',
      subtitle: 'Zeichen, Wörter & Social-Limits zählen',
      keywords: ['zeichenzaehler', 'zeichen', 'woerter', 'counter', 'limit', 'laenge'],
    },
  },
  {
    id: 'uebersetzer',
    title: 'Übersetzer',
    path: '/uebersetzer',
    icon: { navigation: 'uebersetzer' },
    menuItem: { description: 'Texte & Dokumente übersetzen' },
    search: {
      id: 'tool-uebersetzer',
      subtitle: 'Texte & Dokumente mit DeepL übersetzen',
      keywords: ['uebersetzer', 'uebersetzen', 'translate', 'deepl', 'sprache', 'englisch'],
    },
  },
  {
    id: 'transkription',
    title: 'Transkription',
    path: '/transkription',
    icon: { navigation: 'transkription' },
    menuItem: { description: 'Audio zu Text' },
    search: {
      id: 'tool-transkription',
      subtitle: 'Audio mit KI verschriftlichen',
      keywords: [
        'transkription',
        'transkript',
        'audio',
        'meeting',
        'interview',
        'whisper',
        'sprache',
      ],
    },
    favourite: true,
  },
  {
    id: 'voice',
    title: 'Voice',
    path: '/voice',
    icon: { navigation: 'voice' },
    search: {
      id: 'tool-voice',
      title: 'Grünerator Voice',
      subtitle: 'Anrufbeantworter, Vorlesefassung & Audiodeskription',
      keywords: [
        'voice',
        'vertonen',
        'sprachausgabe',
        'stimme',
        'audio',
        'vorlesen',
        'anrufbeantworter',
        'mailbox',
        'ansage',
        'audiodeskription',
        'vorlesefassung',
        'tts',
      ],
    },
    theme: true,
  },
  {
    id: 'newsletter',
    title: 'Newsletter',
    href: NEWSLETTER_SIGNUP_URL,
    icon: { navigation: 'presse-social' },
    menuItem: { description: 'Updates abonnieren' },
  },
  {
    id: 'mcp',
    title: 'MCP-Server',
    href: MCP_GUIDE_URL,
    icon: { actions: 'link' },
    menuItem: { description: 'ChatGPT & Co verbinden' },
  },
  {
    id: 'transparenz',
    title: 'Transparenz',
    path: '/transparenz',
    icon: { navigation: 'transparenz' },
    menuItem: { description: 'Verbrauch & CO₂ des Grünerators' },
  },
  {
    id: 'wrapped',
    title: 'Grünerator Wrapped',
    path: '/wrapped',
    icon: { navigation: 'wrapped' },
    menuItem: { description: 'Dein Jahr 2026 und das der Landesverbände' },
  },
  // F1: id of the former KI-Bilder tile, later the chat card. The Studio's
  // first card now opens a blank canvas on its Vorlagen tab.
  {
    id: 'canvas-ki',
    title: 'Neues Sharepic',
    path: '/studio/sharepic/neu',
    icon: { navigation: 'sharepic' },
    tile: { group: 'studio', description: 'Mit Vorlage oder leerer Seite starten' },
    theme: true,
  },
  // KI-Bilder are made in the chat: the search hit opens it.
  {
    id: 'ki-bild-chat',
    title: 'KI-Bild erstellen',
    path: '/chat',
    icon: { navigation: 'messenger' },
    search: {
      id: 'tool-imagine',
      subtitle: 'Bilder mit KI im Chat erstellen & bearbeiten',
      keywords: [
        'imagine',
        'ki-bild',
        'bild',
        'image',
        'foto',
        'generieren',
        'flux',
        'ai',
        'editor',
      ],
    },
  },
  {
    id: 'studio-videoeditor',
    title: 'Video-Editor',
    path: '/studio/videoeditor',
    icon: { navigation: 'videoEditor' },
    tile: { group: 'studio', description: 'Reels mit Schnitt, Text & Musik', badge: 'Neu' },
    search: {
      id: 'tool-videoeditor',
      title: 'Video-Editor',
      subtitle: 'Videos schneiden, Text & Musik',
      keywords: [
        'video editor',
        'video',
        'editor',
        'schneiden',
        'timeline',
        'reel',
        'musik',
        'clip',
      ],
    },
    theme: true,
  },
  {
    id: 'reels-untertitel',
    title: 'Auto-Untertitel',
    path: '/studio/video',
    icon: { navigation: 'reel' },
    tile: { group: 'studio', description: 'Videos automatisch untertiteln' },
    search: {
      id: 'tool-reel',
      title: 'Untertitel',
      subtitle: 'Social-Clips untertiteln',
      keywords: ['reel', 'video', 'untertitel', 'subtitle', 'clip', 'social', 'tiktok', 'story'],
    },
    theme: true,
  },
  {
    id: 'canvas-vorlagen',
    title: 'Vorlagen',
    path: '/vorlagen',
    icon: { navigation: 'vorlagen' },
    search: {
      id: 'tool-vorlagen',
      subtitle: 'Fertige Sharepic- und Design-Vorlagen',
      keywords: ['vorlagen', 'vorlage', 'template', 'design', 'sharepic'],
    },
    theme: true,
  },
  {
    id: 'profilbild',
    title: 'Profilbild',
    path: '/studio/profilbild',
    icon: { navigation: 'profilbild' },
    search: {
      id: 'tool-profilbild',
      subtitle: 'Profilbild freistellen und Hintergrund wechseln',
      keywords: [
        'profilbild',
        'profil',
        'portrait',
        'avatar',
        'foto',
        'hintergrund',
        'freistellen',
      ],
    },
    theme: true,
  },
  {
    id: 'sticker',
    title: 'Sticker & Hintergründe',
    path: '/studio/sticker',
    icon: { navigation: 'sticker' },
    search: {
      id: 'tool-sticker',
      subtitle: 'Sticker und Hintergründe erstellen, teilen und entdecken',
      keywords: ['sticker', 'aufkleber', 'hintergrund', 'profilbild', 'wahlkampf'],
    },
  },
  {
    id: 'studio-ki-schnitt',
    title: 'KI-Schnitt',
    path: '/studio/ki-schnitt',
    icon: { navigation: 'kiSchnitt' },
    search: {
      id: 'tool-ki-schnitt',
      title: 'KI-Schnitt',
      subtitle: 'Aus Rohvideos einen fertigen Clip schneiden lassen',
      keywords: ['ki-schnitt', 'ki schnitt', 'schnitt', 'schneiden', 'rohvideo', 'reel', 'video'],
    },
  },
  {
    id: 'parteitage',
    title: 'Parteitage',
    path: '/parteitage',
    icon: { navigation: 'reel' },
    search: {
      id: 'tool-parteitage',
      title: 'Parteitage',
      subtitle: 'Reden vom Parteitag untertiteln und schneiden',
      keywords: ['parteitag', 'ldk', 'bdk', 'rede', 'reel'],
    },
  },
  {
    id: 'meetings',
    title: 'Termine',
    path: '/meetings',
    icon: { navigation: 'meetings' },
    search: {
      id: 'tool-meetings',
      subtitle: 'Meetings aufnehmen, Termine finden und Reisekosten abrechnen',
      keywords: [
        'kalender',
        'termine',
        'meeting',
        'sitzung',
        'aufnahme',
        'aufnehmen',
        'mitschrift',
        'protokoll',
        'reisekosten',
        'fahrtkosten',
        'abrechnung',
      ],
    },
  },
  {
    id: 'kalender',
    title: 'Kalender',
    path: '/meetings/kalender',
    icon: { navigation: 'meetings' },
    search: {
      id: 'tool-kalender',
      subtitle: 'Termine, Fristen und Aufgaben auf einen Blick',
      keywords: ['kalender', 'termin', 'termine', 'frist', 'ics', 'abonnieren'],
    },
  },
  {
    id: 'terminumfragen',
    title: 'Terminumfragen',
    path: '/meetings/termine',
    icon: { navigation: 'terminumfragen' },
    search: {
      id: 'tool-terminumfragen',
      subtitle: 'Termine vorschlagen und herausfinden, wann alle können',
      keywords: [
        'terminumfrage',
        'grudel',
        'termin',
        'termine',
        'umfrage',
        'terminfindung',
        'nuudel',
        'doodle',
      ],
    },
  },
  {
    id: 'mail-eingang',
    title: 'Mail-Eingang',
    path: '/mail-eingang',
    icon: { navigation: 'mailEingang' },
    search: {
      id: 'tool-mail-eingang',
      subtitle: 'Weitergeleitete Mails im Grünerator lesen',
      keywords: ['mail-eingang', 'mail', 'e-mail', 'email', 'weiterleiten', 'eingang'],
    },
  },
  // The Mediathek is the Workplace now; kept for its search hit (F1 id).
  {
    id: 'mediathek',
    title: 'Mediathek',
    path: '/workplace',
    icon: { navigation: 'mediathek' },
    search: {
      id: 'tool-mediathek',
      subtitle: 'Alle deine Bilder, Sharepics, KI-Bilder, Videos und Audios',
      keywords: [
        'mediathek',
        'medien',
        'bilder',
        'videos',
        'audio',
        'uploads',
        'hochladen',
        'galerie',
      ],
    },
  },
  {
    id: 'tool-notebooks',
    title: 'Notebooks',
    path: '/marktplatz?art=notebooks',
    icon: { navigation: 'notebooks' },
    search: {
      subtitle: 'Wissensmanagement & Recherche',
      keywords: ['notebooks', 'notebook', 'wissen', 'recherche', 'dokumente'],
    },
  },
  {
    id: 'tool-chat',
    title: 'Chat',
    path: '/chat',
    icon: { navigation: 'messenger' },
    search: {
      subtitle: 'KI-Assistent',
      keywords: ['chat', 'assistent', 'ki', 'gpt', 'frage'],
    },
  },
] as const satisfies readonly ToolDefinition[];

export { TOOLS };

export type ToolId = (typeof TOOLS)[number]['id'];

export interface OfficeSuiteActionDefinition {
  id: string;
  title: string;
  description: string;
  icon: ToolIconRef;
  create: OfficeCreateKind;
}

// The office create actions are not navigable tools (no route of their own), so
// they live outside TOOLS — which also keeps their ids ('docs', 'boards', …) from
// colliding with ToolId while the same strings serve as legacy favourite aliases
// below. "Vorlagen" opens the template gallery; the rest create an empty
// resource and open its editor (see useOfficeCreate and useWorkplaceActions).
// The id doubles as the TOOL_THEME key.
const OFFICE_SUITE_ACTIONS = [
  {
    id: 'vorlagen',
    title: 'Vorlagen',
    description: 'Aus Vorlage starten',
    icon: { navigation: 'vorlagen' },
    create: 'gallery',
  },
  {
    id: 'docs',
    title: 'Leeres Dokument',
    description: 'Leeres Textdokument',
    icon: { navigation: 'docs' },
    create: 'doc',
  },
  {
    id: 'boards',
    title: 'Leeres Board',
    description: 'Leeres Kanban-Board',
    icon: { navigation: 'boards' },
    create: 'board',
  },
  {
    id: 'sheets',
    title: 'Leere Tabelle',
    description: 'Leere Kalkulationstabelle',
    icon: { navigation: 'sheets' },
    create: 'sheet',
  },
  {
    id: 'presentations',
    title: 'Leere Präsentation',
    description: 'Leere Foliensammlung',
    icon: { navigation: 'presentations' },
    create: 'pres',
  },
] as const satisfies readonly OfficeSuiteActionDefinition[];

export type OfficeSuiteActionId = (typeof OFFICE_SUITE_ACTIONS)[number]['id'];

type ThemedToolId = Extract<(typeof TOOLS)[number], { theme: true }>['id'];

/** Every key TOOL_THEME must define: themed tools plus the office create tiles. */
export type ToolThemeId = ThemedToolId | OfficeSuiteActionId;

type MenuItemToolId = Extract<(typeof TOOLS)[number], { menuItem: object }>['id'];

type SearchIdOf<T> = T extends { search: { id: infer I extends string } }
  ? I
  : T extends { search: object; id: infer I extends string }
    ? I
    : never;

/** The ids the global-search catalog uses (`search.id` override or the tool id). */
export type ToolSearchId = SearchIdOf<(typeof TOOLS)[number]>;

/**
 * Workplace and Projekte always stand in the sidebar. They are not favourites:
 * no star, no slot in the list, no row in the „Mehr“ menu.
 */
export const FIXED_RAIL_IDS: readonly string[] = ['canvas', 'projekte'] satisfies ToolId[];

// Einziger Ort für Alt-IDs. Pinned ids survive tool renames in localStorage:
// the favourites store canonicalizes them onto current ids on rehydrate
// (office unification; Gruppen → Spaces → Projekte), and
// LEGACY_FAVOURITE_ITEMS keeps not-yet-migrated pins resolving in the sidebar.
export const LEGACY_TOOL_ID_ALIASES: Record<string, ToolId> = {
  // Studio and Office became the Workplace (12/2026), which kept the Studio's id.
  office: 'canvas',
  docs: 'canvas',
  boards: 'canvas',
  sheets: 'canvas',
  presentations: 'canvas',
  notebooks: 'wissen',
  gruppen: 'projekte',
  spaces: 'projekte',
  // „Alte Vorlagen" (the retired template wizard) became Grünerator-Vorlagen.
  'canvas-sharepics': 'canvas-vorlagen',
  // „Hintergrund entfernen" lives in the canvas editor now; its tile left the Studio.
  freisteller: 'canvas',
  // „Bild erweitern" is the canvas editor's „Erweitern" on a selected image now.
  'bild-erweitern': 'canvas',
};

// Legacy ids kept ONLY so already-pinned favourites still resolve — they are
// part of the sidebar resolution map but never of the visible default set, so
// the global search never surfaces them (their paths are mere redirects to
// the Workplace respectively the Notebooks in the Marktplatz). Includes the former ids of the /projekte tool
// (Gruppen → Spaces → Projekte renames).
const LEGACY_FAVOURITE_ITEMS: readonly {
  id: string;
  title: string;
  path: string;
  icon: ToolIconRef;
}[] = [
  { id: 'docs', title: 'Dokumente', path: '/docs', icon: { navigation: 'docs' } },
  { id: 'boards', title: 'Boards', path: '/boards', icon: { navigation: 'boards' } },
  { id: 'sheets', title: 'Tabellen', path: '/sheets', icon: { navigation: 'sheets' } },
  {
    id: 'presentations',
    title: 'Präsentationen',
    path: '/presentations',
    icon: { navigation: 'presentations' },
  },
  {
    id: 'notebooks',
    title: 'Notebooks',
    path: '/marktplatz?art=notebooks',
    icon: { navigation: 'notebooks' },
  },
  { id: 'gruppen', title: 'Projekte', path: '/projekte', icon: { navigation: 'projekte' } },
  { id: 'spaces', title: 'Projekte', path: '/projekte', icon: { navigation: 'projekte' } },
  // The Grüneratoren tile left the Arbeiten strip for the Marktplatz (the overview is in the sidebar).
  { id: 'agents', title: 'Grüneratoren', path: '/grueneratoren', icon: { component: RiSpyLine } },
  // The Mediathek tile left with the merge into the /studio page (11/2026).
  { id: 'mediathek', title: 'Mediathek', path: '/workplace', icon: { navigation: 'mediathek' } },
  // KI-Schnitt and Parteitage left with the Studio's „Weitere Werkzeuge" menu (11/2026).
  {
    id: 'studio-ki-schnitt',
    title: 'KI-Schnitt',
    path: '/studio/ki-schnitt',
    icon: { navigation: 'kiSchnitt' },
  },
  { id: 'parteitage', title: 'Parteitage', path: '/parteitage', icon: { navigation: 'reel' } },
  // Voice left with it too; the Arbeiten tab links it (see ArbeitenSections).
  { id: 'studio-voice', title: 'Voice', path: '/vertonen', icon: { navigation: 'voice' } },
  // Vorlagen, Profilbild and Sticker left the Studio row (Sticker is a hero icon there now).
  { id: 'canvas-vorlagen', title: 'Vorlagen', path: '/vorlagen', icon: { navigation: 'vorlagen' } },
  {
    id: 'profilbild',
    title: 'Profilbild',
    path: '/studio/profilbild',
    icon: { navigation: 'profilbild' },
  },
  {
    id: 'sticker',
    title: 'Sticker & Hintergründe',
    path: '/studio/sticker',
    icon: { navigation: 'sticker' },
  },
];

// Row order of the "Weitere" menu — reorder the menu here, not in TOOLS. Every
// `menuItem` tool must be listed; toolMenus() throws on a missing one.
const MENU_ORDER = [
  'uebersetzer',
  'mcp',
  'transkription',
  'scanner',
  'zeichenzaehler',
  'newsletter',
  'transparenz',
  'wrapped',
] as const satisfies readonly MenuItemToolId[];

// Curated search-catalog order. Deliberately its own list: the catalog wants
// tool-reel/tool-studio first and tool-imagine before tool-vorlagen, which
// contradicts the studio tile order — no single TOOLS ordering can serve both.
const SEARCH_ORDER = [
  'tool-reel',
  'tool-videoeditor',
  'tool-ki-schnitt',
  'tool-parteitage',
  'tool-studio',
  'tool-imagine',
  'tool-profilbild',
  'tool-sticker',
  'tool-mediathek',
  'tool-scanner',
  'tool-transkription',
  'tool-meetings',
  'tool-kalender',
  'tool-terminumfragen',
  'tool-mail-eingang',
  'tool-voice',
  'tool-zeichenzaehler',
  'tool-uebersetzer',
  'tool-vorlagen',
  'tool-notebooks',
  'tool-chat',
  'tool-suche',
  'tool-agentura',
  'tool-marktplatz',
  'tool-projekte',
  'tool-sites',
] as const satisfies readonly ToolSearchId[];

export function resolveToolIcon(ref: ToolIconRef): IconType {
  if ('component' in ref) return ref.component;
  if ('navigation' in ref) return getIcon('navigation', ref.navigation)!;
  return getIcon('actions', ref.actions)!;
}

// Widened view for the derivations below: iterating the as-const union directly
// would reject access to surface blocks that not every member declares.
const ALL_TOOLS: readonly ToolDefinition[] = TOOLS;

export interface DerivedTile {
  id: string;
  title: string;
  description: string;
  path?: string;
  href?: string;
  audience?: ToolAudience;
  icon: IconType;
  badge?: string;
}

/** Title, target and icon of one tool, with or without a tile — for cards that pick tools by id. */
export function toolLink(id: ToolId): Omit<DerivedTile, 'description' | 'badge'> {
  const tool = ALL_TOOLS.find((t) => t.id === id);
  if (!tool) throw new Error(`unknown tool id: ${id}`);
  return {
    id: tool.id,
    title: tool.title,
    ...(tool.path != null ? { path: tool.path } : {}),
    ...(tool.href != null ? { href: tool.href } : {}),
    ...(tool.audience != null ? { audience: tool.audience } : {}),
    icon: resolveToolIcon(tool.icon),
  };
}

export function toolsWithTile(group: WorkplaceTileGroup): DerivedTile[] {
  const out: DerivedTile[] = [];
  for (const tool of ALL_TOOLS) {
    if (!tool.tile || tool.tile.group !== group) continue;
    out.push({
      id: tool.id,
      title: tool.title,
      description: tool.tile.description,
      ...(tool.path != null ? { path: tool.path } : {}),
      ...(tool.href != null ? { href: tool.href } : {}),
      ...(tool.audience != null ? { audience: tool.audience } : {}),
      icon: resolveToolIcon(tool.icon),
      ...(tool.tile.badge != null ? { badge: tool.tile.badge } : {}),
    });
  }
  return out;
}

export interface DerivedOfficeSuiteTool {
  id: string;
  title: string;
  description: string;
  icon: IconType;
  create: OfficeCreateKind;
}

export function officeSuiteTools(): DerivedOfficeSuiteTool[] {
  return OFFICE_SUITE_ACTIONS.map((action) => ({
    id: action.id,
    title: action.title,
    description: action.description,
    icon: resolveToolIcon(action.icon),
    create: action.create,
  }));
}

export interface DerivedToolMenu {
  id: string;
  title: string;
  description: string;
  icon: IconType;
  items: DerivedTile[];
}

// There is a single menu today, so every `menuItem` tool belongs to the one
// `menuRoot` tool ("Weitere").
export function toolMenus(): DerivedToolMenu[] {
  const menuTools = ALL_TOOLS.filter((tool) => tool.menuItem);
  const unordered = menuTools.filter(
    (tool) => !(MENU_ORDER as readonly string[]).includes(tool.id)
  );
  if (unordered.length > 0) {
    throw new Error(
      `menuItem tool missing from MENU_ORDER: ${unordered.map((t) => t.id).join(', ')}`
    );
  }
  const items: DerivedTile[] = MENU_ORDER.map((id) => {
    const tool = menuTools.find((t) => t.id === id)!;
    return {
      id: tool.id,
      title: tool.title,
      description: tool.menuItem!.description,
      ...((tool.menuItem!.path ?? tool.path) != null
        ? { path: tool.menuItem!.path ?? tool.path }
        : {}),
      ...(tool.href != null ? { href: tool.href } : {}),
      icon: resolveToolIcon(tool.icon),
    };
  });
  const menus: DerivedToolMenu[] = [];
  for (const tool of ALL_TOOLS) {
    if (!tool.menuRoot) continue;
    menus.push({
      id: tool.id,
      title: tool.title,
      description: tool.menuRoot.description,
      icon: resolveToolIcon(tool.icon),
      items,
    });
  }
  return menus;
}

export interface DerivedCatalogEntry {
  id: string;
  title: string;
  subtitle: string;
  path: string;
  icon: IconType | null;
  keywords: string[];
  channel?: InstanceChannel;
}

export function toolSearchCatalog(): DerivedCatalogEntry[] {
  const bySearchId = new Map<string, ToolDefinition>();
  for (const tool of ALL_TOOLS) {
    if (tool.search) bySearchId.set(tool.search.id ?? tool.id, tool);
  }
  return SEARCH_ORDER.map((searchId) => {
    const tool = bySearchId.get(searchId);
    if (!tool?.search || tool.path == null) {
      throw new Error(`SEARCH_ORDER entry without matching searchable tool: ${searchId}`);
    }
    return {
      id: searchId,
      title: tool.search.title ?? tool.title,
      subtitle: tool.search.subtitle,
      path: tool.path,
      icon: resolveToolIcon(tool.search.icon ?? tool.icon),
      keywords: [...tool.search.keywords],
      ...(tool.search.channel ? { channel: tool.search.channel } : {}),
    };
  });
}

export interface DerivedFavouriteItem {
  id: string;
  title: string;
  path: string;
  icon: IconType;
}

export function favouriteToolItems(): DerivedFavouriteItem[] {
  const out: DerivedFavouriteItem[] = [];
  for (const tool of ALL_TOOLS) {
    if (!tool.favourite || tool.path == null) continue;
    out.push({
      id: tool.id,
      title: typeof tool.favourite === 'object' ? tool.favourite.title : tool.title,
      path: tool.path,
      icon: resolveToolIcon(tool.icon),
    });
  }
  return out;
}

export function legacyFavouriteItems(): DerivedFavouriteItem[] {
  return LEGACY_FAVOURITE_ITEMS.map((item) => ({
    id: item.id,
    title: item.title,
    path: item.path,
    icon: resolveToolIcon(item.icon),
  }));
}

/** Grid tiles pinnable via their star: Arbeiten row first, then the /studio
 * strip — mirroring the old `[...WORKPLACE_TOOLS, ...CANVAS_TOOLS]` order. */
export function gridFavouriteItems(): DerivedFavouriteItem[] {
  const out: DerivedFavouriteItem[] = [];
  for (const group of ['organisieren', 'studio'] as const) {
    for (const tile of toolsWithTile(group)) {
      if (tile.path == null || tile.href != null) continue;
      out.push({ id: tile.id, title: tile.title, path: tile.path, icon: tile.icon });
    }
  }
  return out;
}

/** Dropdown-card tools pinnable from within the menu (internal routes only). */
export function menuFavouriteItems(): DerivedFavouriteItem[] {
  const out: DerivedFavouriteItem[] = [];
  for (const menu of toolMenus()) {
    for (const item of menu.items) {
      if (item.path == null || item.href != null) continue;
      if (ALL_TOOLS.find((t) => t.id === item.id)?.menuItem?.path) continue;
      out.push({ id: item.id, title: item.title, path: item.path, icon: item.icon });
    }
  }
  return out;
}
