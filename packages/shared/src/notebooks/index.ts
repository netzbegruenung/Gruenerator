/**
 * Single source of truth for the **system notebook list** shared across platforms.
 *
 * Adding a notebook used to mean editing four parallel hardcoded lists (web gallery,
 * mobile gallery, chat `notebookMentionables`, and the icon map) which inevitably drifted
 * — e.g. Bayern shipped on web + chat but was silently missing from the mobile gallery.
 * This registry is the one place a notebook is defined; web/mobile galleries and the chat
 * mention picker all derive from it.
 *
 * **Pure data — no `react-icons`, no `react-native`.** Icons can't live here: web/chat use
 * `react-icons` component types, mobile uses Ionicons string names, and RN can't render
 * react-icons' SVGs. Instead, the notebook `id` is the shared key and each platform keeps a
 * `Record<NotebookId, …>` icon map (`@gruenerator/shared/notebook-icons` for web/chat, a
 * local Ionicons map on mobile). Because `Record<Union, T>` requires every key, adding a
 * `NotebookId` here forces a compile error on any platform whose icon map is missing it.
 *
 * Exposed via the dedicated `@gruenerator/shared/notebooks` subpath so it stays free of
 * UI-framework imports and is safe for backend, mobile, and web alike.
 */
import {
  DEFAULT_INSTANCE_ID,
  getInstance,
  isChannelServedBy,
  policyCoversNotebook,
  type InstanceChannel,
  type InstanceId,
  type InstancePolicyView,
} from '../instances/index.js';

export type NotebookCategory =
  'bundesebene' | 'landesebene' | 'parlamente' | 'weitere' | 'oesterreich';

export type NotebookAudience = 'de-DE' | 'de-AT' | 'all';

/**
 * Hand-written union (not `as const` inference) so it can both `satisfies`-check the
 * registry array AND drive `Record<NotebookId, …>` exhaustiveness on each platform's icon
 * map. Renaming/adding a notebook here is the single edit that ripples out as type errors.
 */
export type NotebookId =
  | 'gruenerator-notebook'
  | 'gruene-notebook'
  | 'bundestagsfraktion-notebook'
  | 'hamburg-notebook'
  | 'schleswig-holstein-notebook'
  | 'thueringen-notebook'
  | 'berlin-notebook'
  | 'mecklenburg-vorpommern-notebook'
  | 'brandenburg-notebook'
  | 'bayern-notebook'
  | 'sachsen-anhalt-notebook'
  | 'sachsen-notebook'
  | 'hessen-notebook'
  | 'saarland-notebook'
  | 'nordrhein-westfalen-notebook'
  | 'oesterreich-notebook'
  | 'kommunalwiki-notebook'
  | 'gruenblog-notebook'
  | 'abgeordnetenwatch-notebook'
  | 'bundestag-dip-notebook'
  | 'bundesrat-notebook'
  | 'boell-stiftung-notebook'
  | 'landtag-nrw-notebook'
  | 'landtag-berlin-notebook'
  | 'landtag-bayern-notebook'
  | 'parteitage-notebook'
  | 'wahlpruefsteine-notebook';

export interface NotebookDefinition {
  id: NotebookId;
  /** Gallery title, e.g. "Hamburg". */
  title: string;
  /** Gallery long description. */
  description: string;
  /** Short gallery badge, e.g. "Archiv", "3 Programme". */
  meta: string;
  tags: string[];
  order: number;
  category: NotebookCategory;
  /** Locale visibility. CLAUDE.md mandate: tag explicitly. */
  audience: NotebookAudience;
  /**
   * The global off switch: gone from every listing AND unroutable — the backend
   * gate (`notebookCollectionMap.ts`) rejects it and the mention picker drops
   * it. Defaults to true when omitted.
   *
   * This is deliberately harsher than an instance's `hide`, which keeps a direct
   * link working; see {@link isNotebookResolvableIn}. (An earlier version of this
   * comment claimed `enabled: false` stayed routable so links would not 404 —
   * it never did.)
   */
  enabled?: boolean;
  /**
   * Maturity of this notebook. Omitted means `stable` — visible on every
   * instance. `internal` replaces the former `devOnly` flag and is served only
   * by the `local` instance; `preview` additionally reaches beta.
   */
  channel?: InstanceChannel;
  /**
   * Agent identifier to pre-select when entering this notebook. Typed as `string` here to
   * keep the registry framework-agnostic; web casts to `SystemAgentId` so renames there
   * still fail at compile time.
   */
  defaultAgent?: string;
  /**
   * How a question names this notebook beyond its lowercased title — common
   * spellings ("MV", "Böll") or the title without filler. Read through
   * {@link getNotebookQueryAliases}.
   */
  queryAliases?: readonly string[];
  /** Chat @-mention picker metadata (copy intentionally differs from the gallery). */
  mention: {
    /** Alias typed after `@`, e.g. 'hamburg', 'at', 'alle'. */
    alias: string;
    /** Mention title, e.g. "Grüne Hamburg". */
    title: string;
    /** Short mention description. */
    description: string;
    /** Emoji fallback avatar. */
    avatar: string;
    backgroundColor: string;
  };
}

/**
 * The canonical notebook list — a reconciled superset of the previously separate web,
 * mobile, and chat-mention lists. Entries are listed grouped by category for readability;
 * the `order` field (not array position) drives sort order in the galleries.
 */
export const NOTEBOOK_REGISTRY = [
  {
    id: 'gruenerator-notebook',
    title: 'Grünerator',
    description: 'Durchsucht automatisch mehrere Quellen parallel und kombiniert die Ergebnisse.',
    meta: 'Mehrere Quellen',
    tags: ['Multi-Suche', 'Empfohlen'],
    order: 0,
    category: 'bundesebene',
    audience: 'all',
    mention: {
      alias: 'alle',
      title: 'Alle Quellen',
      description: 'Durchsucht mehrere Quellen parallel',
      avatar: '🔍',
      backgroundColor: '#316049',
    },
  },
  {
    id: 'gruene-notebook',
    title: 'Bundesverband',
    queryAliases: ['bundesverband', 'grundsatzprogramm', 'bundespartei'],
    description: 'Durchsuchbar sind die offiziellen Grundsatzprogramme von Bündnis 90/Die Grünen.',
    meta: '3 Programme',
    tags: ['Grundsatzprogramm', 'EU-Wahl', 'Regierung'],
    order: 1,
    category: 'bundesebene',
    audience: 'de-DE',
    mention: {
      alias: 'grundsatz',
      title: 'Grundsatzprogramm',
      description: 'Grundsatzprogramme von Bündnis 90/Die Grünen',
      avatar: '📗',
      backgroundColor: '#316049',
    },
  },
  {
    id: 'bundestagsfraktion-notebook',
    title: 'Bundestagsfraktion',
    queryAliases: ['bundestagsfraktion', 'bundestag'],
    description:
      'Durchsuchbar sind die offiziellen Inhalte von gruene-bundestag.de – Fachtexte, politische Ziele und einfache Erklärungen.',
    meta: '542 Artikel',
    tags: ['Fachtexte', 'Ziele', 'Einfach erklärt'],
    order: 2,
    category: 'parlamente',
    audience: 'de-DE',
    mention: {
      // NICHT 'bundestag': diesen Alias beansprucht das DIP-Tool
      // (Drucksachen/Reden/Gesetzgebung) in `packages/chat` als `identifier`.
      // `rebuildMentionableMap` reiht Notebooks VOR Tools und nimmt den ersten
      // Treffer, also hat dieses Notebook das Tool vollständig verdeckt — per
      // @-Mention war die offizielle Bundestags-Dokumentation unerreichbar.
      // Bestehende Threads bleiben heil: der persistierte Mention-Token trägt
      // `notebook:<id>`, nicht den Alias.
      alias: 'bundestagsfraktion',
      title: 'Bundestagsfraktion',
      description: 'Inhalte von gruene-bundestag.de',
      avatar: '🏛️',
      backgroundColor: '#316049',
    },
  },
  {
    id: 'oesterreich-notebook',
    title: 'Die Grünen Österreich',
    queryAliases: ['österreich', 'oesterreich'],
    description:
      'Durchsuchbar sind die offiziellen Programme von Die Grünen – Die Grüne Alternative Österreich.',
    meta: '3 Programme',
    tags: ['Österreich', 'Grundsatzprogramm', 'Nationalrat'],
    order: 3,
    category: 'oesterreich',
    audience: 'de-AT',
    mention: {
      alias: 'at',
      title: 'Grüne Österreich',
      description: 'Programme von Die Grünen Österreich',
      avatar: '🇦🇹',
      backgroundColor: '#88B04B',
    },
  },
  {
    id: 'hamburg-notebook',
    title: 'Hamburg',
    description: 'Durchsuchbar sind Beschlüsse und Pressemitteilungen der Grünen Hamburg.',
    meta: 'Archiv',
    tags: ['Test', 'Hamburg', 'Beschlüsse', 'Presse'],
    order: 4,
    category: 'landesebene',
    audience: 'de-DE',
    // LV Hamburg decided against keeping their notebook. Turned off here (the
    // single switch): hidden from galleries, chat picker, hub and agents, and
    // skipped by scheduled scraping — while the data stays intact and links stay
    // routable. To re-enable, delete this one line.
    enabled: false,
    defaultAgent: 'gruenerator-oeffentlichkeitsarbeit-hamburg',
    mention: {
      alias: 'hamburg',
      title: 'Grüne Hamburg',
      description: 'Beschlüsse und Presse der Grünen Hamburg',
      avatar: '⚓',
      backgroundColor: '#316049',
    },
  },
  {
    id: 'schleswig-holstein-notebook',
    title: 'Schleswig-Holstein',
    queryAliases: ['schleswig', 'holstein', 'sh'],
    description:
      'Durchsuchbar ist das Wahlprogramm der Grünen Schleswig-Holstein zur Landtagswahl.',
    meta: '1 Programm',
    tags: ['Test', 'Schleswig-Holstein', 'Wahlprogramm'],
    order: 5,
    category: 'landesebene',
    audience: 'de-DE',
    enabled: false,
    defaultAgent: 'gruenerator-oeffentlichkeitsarbeit-schleswig-holstein',
    mention: {
      alias: 'sh',
      title: 'Grüne Schleswig-Holstein',
      description: 'Wahlprogramm Schleswig-Holstein',
      avatar: '🌊',
      backgroundColor: '#316049',
    },
  },
  {
    id: 'thueringen-notebook',
    title: 'Thüringen',
    queryAliases: ['thüringen', 'thueringen'],
    description:
      'Durchsuchbar sind Beschlüsse, Wahlprogramme und Pressemitteilungen der Grünen Thüringen.',
    meta: 'Archiv',
    tags: ['Offiziell', 'Thüringen', 'Beschlüsse', 'Wahlprogramme', 'Presse'],
    order: 6,
    category: 'landesebene',
    audience: 'de-DE',
    defaultAgent: 'gruenerator-oeffentlichkeitsarbeit-thueringen',
    mention: {
      alias: 'thüringen',
      title: 'Grüne Thüringen',
      description: 'Beschlüsse und Wahlprogramme Thüringen',
      avatar: '🏔️',
      backgroundColor: '#316049',
    },
  },
  {
    id: 'berlin-notebook',
    title: 'Berlin',
    description:
      'Durchsuchbar sind Wahlprogramm 2026, Pressemitteilungen, Beschlüsse und Wahlprüfsteine der Grünen Berlin.',
    meta: 'Archiv',
    tags: ['Berlin', 'Wahlprogramm', 'Beschlüsse', 'Presse', 'Wahlprüfsteine'],
    order: 7,
    category: 'landesebene',
    audience: 'de-DE',
    defaultAgent: 'gruenerator-oeffentlichkeitsarbeit-berlin',
    mention: {
      alias: 'berlin',
      title: 'Grüne Berlin',
      description: 'Wahlprogramm 2026, Pressemitteilungen, Beschlüsse und Wahlprüfsteine Berlin',
      avatar: '🐻',
      backgroundColor: '#316049',
    },
  },
  {
    id: 'mecklenburg-vorpommern-notebook',
    title: 'Mecklenburg-Vorpommern',
    queryAliases: ['mecklenburg', 'vorpommern', 'meckpomm', 'meck-pomm', 'mv'],
    description:
      'Durchsuchbar sind Pressemitteilungen und Parteitagsbeschlüsse der Grünen Mecklenburg-Vorpommern (Landesverband & Fraktion).',
    meta: 'Archiv',
    tags: ['Mecklenburg-Vorpommern', 'Beschlüsse', 'Presse'],
    order: 8,
    category: 'landesebene',
    audience: 'de-DE',
    defaultAgent: 'gruenerator-oeffentlichkeitsarbeit-mecklenburg-vorpommern',
    mention: {
      alias: 'mv',
      title: 'Grüne Mecklenburg-Vorpommern',
      description: 'Presse und Parteitagsbeschlüsse MV',
      avatar: '🦅',
      backgroundColor: '#316049',
    },
  },
  {
    id: 'brandenburg-notebook',
    title: 'Brandenburg',
    description:
      'Durchsuchbar sind Pressemitteilungen, Beschlüsse und das Landtagswahlprogramm 2024 der Brandenburger Bündnisgrünen.',
    meta: 'Archiv',
    tags: ['Brandenburg', 'Beschlüsse', 'Presse', 'Wahlprogramm'],
    order: 9,
    category: 'landesebene',
    audience: 'de-DE',
    defaultAgent: 'gruenerator-oeffentlichkeitsarbeit-brandenburg',
    mention: {
      alias: 'brandenburg',
      title: 'Grüne Brandenburg',
      description: 'Presse, Beschlüsse und Landtagswahlprogramm 2024 Brandenburg',
      avatar: '🦅',
      backgroundColor: '#316049',
    },
  },
  {
    id: 'bayern-notebook',
    title: 'Bayern',
    description:
      'Durchsuchbar sind Pressemitteilungen, Beschlüsse und das Regierungsprogramm der Grünen Bayern.',
    meta: 'Archiv',
    tags: ['Bayern', 'Presse', 'Beschlüsse', 'Regierungsprogramm'],
    order: 10,
    category: 'landesebene',
    audience: 'de-DE',
    defaultAgent: 'gruenerator-oeffentlichkeitsarbeit-bayern',
    mention: {
      alias: 'bayern',
      title: 'Grüne Bayern',
      description: 'Pressemitteilungen, Beschlüsse und Regierungsprogramm Bayern',
      avatar: '🦁',
      backgroundColor: '#316049',
    },
  },
  {
    id: 'sachsen-anhalt-notebook',
    title: 'Sachsen-Anhalt',
    queryAliases: ['sachsen-anhalt', 'sachsen anhalt'],
    description:
      'Durchsuchbar sind Pressemitteilungen, Beschlüsse und das Landtagswahlprogramm 2026 der Grünen Sachsen-Anhalt.',
    meta: 'Archiv',
    tags: ['Sachsen-Anhalt', 'Presse', 'Beschlüsse', 'Wahlprogramm'],
    order: 11,
    category: 'landesebene',
    audience: 'de-DE',
    defaultAgent: 'gruenerator-oeffentlichkeitsarbeit-sachsen-anhalt',
    mention: {
      alias: 'sachsen-anhalt',
      title: 'Grüne Sachsen-Anhalt',
      description: 'Presse, Beschlüsse und Landtagswahlprogramm 2026 Sachsen-Anhalt',
      avatar: '🌾',
      backgroundColor: '#316049',
    },
  },
  {
    id: 'sachsen-notebook',
    title: 'Sachsen',
    description:
      'Durchsuchbar sind Pressemitteilungen, Beschlüsse und das Landtagswahlprogramm 2024 der Grünen Sachsen.',
    meta: 'Archiv',
    tags: ['Sachsen', 'Presse', 'Beschlüsse', 'Wahlprogramm'],
    order: 14,
    category: 'landesebene',
    audience: 'de-DE',
    mention: {
      alias: 'sachsen',
      title: 'Grüne Sachsen',
      description: 'Presse, Beschlüsse und Landtagswahlprogramm 2024 Sachsen',
      avatar: '🌳',
      backgroundColor: '#316049',
    },
  },
  {
    id: 'hessen-notebook',
    title: 'Hessen',
    description:
      'Durchsuchbar sind Pressemitteilungen und Beschlüsse der Grünen Hessen (Landesverband & Fraktion).',
    meta: 'Archiv',
    tags: ['Hessen', 'Presse', 'Beschlüsse'],
    order: 12,
    category: 'landesebene',
    audience: 'de-DE',
    defaultAgent: 'gruenerator-oeffentlichkeitsarbeit-hessen',
    mention: {
      alias: 'hessen',
      title: 'Grüne Hessen',
      description: 'Presse und Beschlüsse Hessen',
      avatar: '🦁',
      backgroundColor: '#316049',
    },
  },
  {
    id: 'saarland-notebook',
    title: 'Saarland',
    description:
      'Durchsuchbar sind Pressemitteilungen, Artikel und Parteitagsbeschlüsse der Grünen Saarland.',
    meta: 'Archiv',
    tags: ['Saarland', 'Presse', 'Artikel', 'Beschlüsse'],
    order: 13,
    category: 'landesebene',
    audience: 'de-DE',
    defaultAgent: 'gruenerator-oeffentlichkeitsarbeit-saarland',
    mention: {
      alias: 'saar',
      title: 'Grüne Saarland',
      description: 'Presse, Artikel und Parteitagsbeschlüsse Saarland',
      avatar: '🏭',
      backgroundColor: '#316049',
    },
  },
  {
    id: 'nordrhein-westfalen-notebook',
    title: 'Nordrhein-Westfalen',
    description:
      'Durchsuchbar sind Pressemitteilungen und Beschlüsse der Grünen NRW sowie Pressemitteilungen und Publikationen der Grünen Landtagsfraktion NRW.',
    meta: 'Archiv',
    tags: ['Nordrhein-Westfalen', 'NRW', 'Presse', 'Beschlüsse'],
    order: 14,
    category: 'landesebene',
    audience: 'de-DE',
    defaultAgent: 'gruenerator-oeffentlichkeitsarbeit-nordrhein-westfalen',
    mention: {
      alias: 'nrw',
      title: 'Grüne NRW',
      description: 'Presse und Beschlüsse NRW (Landesverband & Fraktion)',
      avatar: '🌻',
      backgroundColor: '#316049',
    },
  },
  {
    id: 'kommunalwiki-notebook',
    title: 'KommunalWiki',
    description:
      'Fachwissen zur Kommunalpolitik – durchsuchbar über das KommunalWiki der Heinrich-Böll-Stiftung.',
    meta: 'Wiki',
    tags: ['Kommunalpolitik', 'Böll-Stiftung'],
    order: 6,
    category: 'weitere',
    audience: 'de-DE',
    mention: {
      alias: 'kommunalwiki',
      title: 'KommunalWiki',
      description: 'Fachwissen zur Kommunalpolitik',
      avatar: '📚',
      backgroundColor: '#316049',
    },
  },
  {
    id: 'gruenblog-notebook',
    title: 'Grünblog',
    queryAliases: ['grünblog', 'gruenblog'],
    description: 'Durchsuchbar sind die Artikel des Grünblogs – dem Onlinemagazin der Grünen.',
    meta: 'Magazin',
    tags: ['Grünblog', 'Magazin', 'Wissen', 'Meinen', 'Machen'],
    order: 7,
    category: 'weitere',
    audience: 'de-DE',
    mention: {
      alias: 'gruenblog',
      title: 'Grünblog',
      description: 'Onlinemagazin der Grünen',
      avatar: '📰',
      backgroundColor: '#316049',
    },
  },
  {
    id: 'abgeordnetenwatch-notebook',
    title: 'Abgeordnetenwatch',
    description:
      'Durchsuchbar sind namentliche Abstimmungen (mit dem Votum der Grünen-Fraktion) und Nebentätigkeiten von Abgeordneten – auf Basis der offenen Daten von Abgeordnetenwatch.',
    meta: 'Transparenz',
    tags: ['Abstimmungen', 'Nebentätigkeiten', 'Transparenz', 'Bundestag'],
    order: 7,
    category: 'parlamente',
    audience: 'de-DE',
    mention: {
      alias: 'transparenz',
      title: 'Abgeordnetenwatch',
      description: 'Abstimmungen & Nebentätigkeiten von Abgeordneten',
      avatar: '🗳️',
      backgroundColor: '#4B5563',
    },
  },
  {
    id: 'bundestag-dip-notebook',
    title: 'Bundestag: Reden & Drucksachen',
    queryAliases: ['plenum', 'plenarreden', 'drucksachen'],
    description:
      'Durchsuchbar sind Plenarreden und der Volltext von Gesetzentwürfen, Anträgen, Anfragen und Beschlussempfehlungen aus der Dokumentation des Bundestags (DIP) – filterbar nach Fraktion, Wahlperiode, Redner*in und Dokumenttyp.',
    meta: '21. Wahlperiode',
    tags: ['Reden', 'Gesetzentwürfe', 'Anträge', 'Anfragen', 'Bundestag'],
    order: 6,
    category: 'parlamente',
    audience: 'de-DE',
    mention: {
      // 'bundestag' gehört dem DIP-Werkzeug (siehe bundestagsfraktion-notebook).
      alias: 'plenum',
      title: 'Bundestag: Reden & Drucksachen',
      description: 'Plenarreden und Drucksachen aus dem DIP',
      avatar: '🏛️',
      backgroundColor: '#4B5563',
    },
  },
  {
    id: 'bundesrat-notebook',
    title: 'Bundesrat: Drucksachen',
    queryAliases: ['bundesrat', 'länderkammer'],
    description:
      'Durchsuchbar ist der Volltext von Bundesrats-Drucksachen aus der Dokumentation des Bundestags (DIP): Gesetzentwürfe, Anträge der Länder und Beschlüsse – filterbar nach Dokumenttyp und Urheber.',
    meta: 'Seit 2025',
    tags: ['Gesetzentwürfe', 'Anträge', 'Länder', 'Bundesrat'],
    order: 6,
    category: 'parlamente',
    audience: 'de-DE',
    channel: 'preview',
    mention: {
      alias: 'bundesrat',
      title: 'Bundesrat: Drucksachen',
      description: 'Drucksachen des Bundesrats aus dem DIP',
      avatar: '🏛️',
      backgroundColor: '#4B5563',
    },
  },
  {
    id: 'boell-stiftung-notebook',
    title: 'Heinrich-Böll-Stiftung',
    queryAliases: ['böll', 'boell', 'böll-stiftung'],
    description: 'Durchsuchbar sind Analysen, Dossiers und Atlanten der Heinrich-Böll-Stiftung.',
    meta: 'Publikationen',
    tags: ['Analysen', 'Dossiers', 'Atlanten'],
    order: 7,
    category: 'weitere',
    audience: 'de-DE',
    channel: 'internal',
    mention: {
      alias: 'böll',
      title: 'Heinrich-Böll-Stiftung',
      description: 'Analysen und Dossiers der Böll-Stiftung',
      avatar: '📖',
      backgroundColor: '#316049',
    },
  },
  {
    id: 'landtag-nrw-notebook',
    title: 'Landtag NRW',
    queryAliases: ['landtag nrw', 'landtag nordrhein-westfalen', 'nrw-landtag'],
    description:
      'Durchsuchbar sind Drucksachen, Plenar- und Ausschussprotokolle der laufenden Wahlperiode des Landtags Nordrhein-Westfalen – mit Beschlüssen, Abstimmungsergebnissen und Redner*innen.',
    meta: 'Parlament',
    tags: ['Landtag', 'NRW', 'Drucksachen', 'Plenarprotokolle', 'Ausschüsse'],
    order: 15,
    category: 'parlamente',
    audience: 'de-DE',
    mention: {
      alias: 'landtagnrw',
      title: 'Landtag NRW',
      description: 'Drucksachen und Protokolle des Landtags NRW',
      avatar: '🏛️',
      backgroundColor: '#316049',
    },
  },
  {
    id: 'landtag-berlin-notebook',
    title: 'Abgeordnetenhaus Berlin',
    // Abgelöst durch `@abgeordnetenhaus` (PARDOK live). Der Eintrag bleibt, weil
    // gespeicherte Threads und Projekt-Freigaben die Id tragen; die Sammlung
    // gibt es nicht mehr — wieder einschalten heißt neu befüllen.
    enabled: false,
    // Nicht „berlin": das ist das Notebook der Berliner Grünen.
    queryAliases: [
      'abgeordnetenhaus',
      'abgeordnetenhaus berlin',
      'berliner abgeordnetenhaus',
      'agh',
    ],
    description:
      'Durchsuchbar sind Drucksachen, Plenar- und Ausschussprotokolle der laufenden Wahlperiode des Abgeordnetenhauses von Berlin – Schriftliche Anfragen mit den Antworten des Senats, Debatten je Tagesordnungspunkt, Anträge und Beschlussempfehlungen.',
    meta: 'Parlament',
    tags: ['Abgeordnetenhaus', 'Berlin', 'Drucksachen', 'Plenarprotokolle', 'Ausschüsse'],
    order: 16,
    category: 'parlamente',
    audience: 'de-DE',
    mention: {
      alias: 'agh',
      title: 'Abgeordnetenhaus Berlin',
      description: 'Drucksachen und Protokolle des Abgeordnetenhauses',
      avatar: '🏛️',
      backgroundColor: '#316049',
    },
  },
  {
    id: 'landtag-bayern-notebook',
    title: 'Bayerischer Landtag',
    // Nicht „bayern": das ist das Notebook der bayerischen Grünen.
    queryAliases: ['bayerischer landtag', 'landtag bayern', 'bayern landtag', 'maximilianeum'],
    description:
      'Durchsuchbar sind Drucksachen und Plenarprotokolle der laufenden Wahlperiode des Bayerischen Landtags – Schriftliche Anfragen mit den Antworten der Staatsregierung, Anträge, Gesetzentwürfe und Debatten je Tagesordnungspunkt.',
    meta: 'Parlament',
    tags: ['Landtag', 'Bayern', 'Drucksachen', 'Plenarprotokolle'],
    order: 17,
    category: 'parlamente',
    audience: 'de-DE',
    channel: 'preview',
    mention: {
      alias: 'landtagbayern',
      title: 'Bayerischer Landtag',
      description: 'Drucksachen und Protokolle des Bayerischen Landtags',
      avatar: '🏛️',
      backgroundColor: '#316049',
    },
  },
  {
    id: 'parteitage-notebook',
    title: 'Parteitage',
    queryAliases: ['parteitag', 'ldk', 'landesdelegiertenkonferenz', 'antragsgrün', 'antragsgruen'],
    description:
      'Durchsuchbar sind Anträge, Änderungsanträge und Beschlüsse grüner Parteitage aus Antragsgrün – mit Status, Antragsteller*innen und dem Votum der Antragskommission, filterbar nach Parteitag. Bisher die Landesdelegiertenkonferenzen und Landesparteiräte der GRÜNEN NRW.',
    meta: 'Antragsgrün',
    tags: ['Parteitage', 'Anträge', 'Änderungsanträge', 'Beschlüsse', 'LDK'],
    order: 4,
    category: 'bundesebene',
    audience: 'de-DE',
    channel: 'preview',
    mention: {
      alias: 'parteitage',
      title: 'Parteitage',
      description: 'Anträge, Änderungsanträge und Beschlüsse von Parteitagen',
      avatar: '📋',
      backgroundColor: '#316049',
    },
  },
  {
    id: 'wahlpruefsteine-notebook',
    title: 'Wahlprüfsteine',
    queryAliases: ['wahlprüfstein', 'wahlpruefsteine', 'wps'],
    description:
      'Durchsuchbar sind die Antworten von Bündnis 90/Die Grünen auf Wahlprüfsteine von Verbänden zur Bundestagswahl 2021 und 2025 und zur Europawahl 2024 – Frage für Frage, filterbar nach Wahl und Thema.',
    meta: '662 Kataloge',
    tags: ['Wahlprüfsteine', 'Verbände', 'Bundestagswahl', 'Europawahl'],
    order: 3,
    category: 'bundesebene',
    audience: 'de-DE',
    mention: {
      // Nicht 'wahlpruefstein': so heißt das Rezept, und Notebooks verdecken
      // in `rebuildMentionableMap` alles, was nach ihnen kommt.
      alias: 'wahlpruefsteine',
      title: 'Wahlprüfsteine',
      description: 'Antworten der Grünen auf Wahlprüfsteine (Bund, Europa)',
      avatar: '📋',
      backgroundColor: '#316049',
    },
  },
] satisfies readonly NotebookDefinition[];

const isEnabled = (nb: NotebookDefinition): boolean => nb.enabled !== false;

export const getNotebookDefinition = (id: string): NotebookDefinition | undefined =>
  NOTEBOOK_REGISTRY.find((nb) => nb.id === id);

/**
 * Whether a notebook is enabled, by id. Unknown ids are treated as enabled so
 * non-registry notebooks (user notebooks, agent-only collections) aren't
 * accidentally gated. The single switch for a Landesverband is `enabled: false`
 * on its registry entry — every discovery surface derives its gating from here.
 */
export const isNotebookEnabled = (id: string): boolean => {
  const nb = getNotebookDefinition(id);
  return nb ? isEnabled(nb) : true;
};

/**
 * Ids of notebooks explicitly disabled via `enabled: false`. The single cascade
 * source: backend chat routing, the chat mention picker, LV hub discovery, the
 * agent inventory, and scheduled scraping all derive their gating from this set.
 */
export const getDisabledNotebookIds = (): ReadonlySet<string> =>
  new Set(NOTEBOOK_REGISTRY.filter((nb) => nb.enabled === false).map((nb) => nb.id));

/**
 * Options accepted by every notebook view. `instance` defaults to
 * {@link DEFAULT_INSTANCE_ID}, so a caller that passes nothing keeps seeing the
 * conservative production selection — which is what makes adding the instance
 * axis a no-op for call sites that have not been touched yet.
 */
export interface NotebookViewOptions {
  instance?: InstanceId;
}

const instanceOf = (opts: NotebookViewOptions): InstanceId => opts.instance ?? DEFAULT_INSTANCE_ID;

/**
 * Does this instance *offer* the notebook? False for anything the instance
 * hides or blocks, and for content whose channel it does not serve.
 *
 * This is the discovery question — galleries, mention pickers, agent
 * inventories — and it is also the gate for *implicit* chat search: a notebook
 * the instance does not offer must not turn up as a source in a turn that never
 * asked for it. It is NOT the question of whether a direct link resolves; see
 * {@link isNotebookResolvableIn}.
 */
export const isNotebookOfferedIn = (id: string, instanceId: InstanceId): boolean => {
  const nb = getNotebookDefinition(id);
  // Unknown ids (user notebooks, agent-only collections) are never gated.
  if (!nb) return true;
  return isNotebookOfferedUnder(nb, getInstance(instanceId));
};

/**
 * {@link isNotebookOfferedIn} against a policy view rather than a registered
 * instance id — the form the two tiers can actually be tested in, and the one
 * the backend gate is built from.
 */
export const isNotebookOfferedUnder = (
  nb: NotebookDefinition,
  view: InstancePolicyView
): boolean => {
  if (!isEnabled(nb)) return false;
  if (!isChannelServedBy(nb.channel, view)) return false;
  return !policyCoversNotebook(view.hide, nb) && !policyCoversNotebook(view.block, nb);
};

/**
 * Does a direct link / explicit mention still resolve on this instance?
 *
 * Only the `block` tier and the global `enabled: false` switch say no. Merely
 * *hidden* notebooks stay resolvable on purpose, so a link shared from another
 * instance never dies (URL-Sonderrecht, CLAUDE.md) — and when such a link is
 * opened, search inside that notebook has to keep working, otherwise the link
 * leads to an empty page, which is worse than a 404.
 */
export const isNotebookResolvableIn = (id: string, instanceId: InstanceId): boolean => {
  const nb = getNotebookDefinition(id);
  if (!nb) return true;
  return isNotebookResolvableUnder(nb, getInstance(instanceId));
};

/** {@link isNotebookResolvableIn} against a policy view. See {@link isNotebookOfferedUnder}. */
export const isNotebookResolvableUnder = (
  nb: NotebookDefinition,
  view: InstancePolicyView
): boolean => {
  if (!isEnabled(nb)) return false;
  if (!isChannelServedBy(nb.channel, view)) return false;
  return !policyCoversNotebook(view.block, nb);
};

/**
 * Notebooks the instance offers, sorted by `order`.
 */
export const getOrderedNotebooks = (opts: NotebookViewOptions = {}): NotebookDefinition[] => {
  const instanceId = instanceOf(opts);
  return NOTEBOOK_REGISTRY.filter((nb) => isNotebookOfferedIn(nb.id, instanceId)).sort(
    (a, b) => a.order - b.order
  );
};

/**
 * Notebooks visible to a given locale: those tagged for that locale plus `audience: 'all'`.
 * Mirrors the web gallery's German/Austrian split so mobile can apply the same filtering.
 */
export const getNotebooksForAudience = (
  locale: 'de-DE' | 'de-AT',
  opts: NotebookViewOptions = {}
): NotebookDefinition[] =>
  getOrderedNotebooks(opts).filter((nb) => nb.audience === 'all' || nb.audience === locale);

export const getNotebooksByCategory = (
  category: NotebookCategory,
  opts: NotebookViewOptions = {}
): NotebookDefinition[] => getOrderedNotebooks(opts).filter((nb) => nb.category === category);

/** Lowercased words/phrases that identify a notebook inside a question: its
 *  title plus its `queryAliases`. */
export const getNotebookQueryAliases = (nb: { id: string; title: string }): string[] => [
  nb.title.toLowerCase(),
  ...(getNotebookDefinition(nb.id)?.queryAliases ?? []),
];

export * from './overviewFormat.js';

export * from './shelves.js';
