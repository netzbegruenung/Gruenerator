/**
 * The products built from this code base. A product sits above the instances:
 * every instance (`../instances`) belongs to exactly one.
 *
 * Restrictions are allowlists. `null` means "no restriction" and is what the
 * Grünerator has everywhere, so new content appears there by default. Any other
 * product names what it serves, so new content stays out until someone adds it.
 *
 * Pure data and pure functions, no `import.meta.env`: web, mobile and API share
 * this module.
 */
import type { ChatIntentId } from '../chat-intents/index.js';

export interface ProductDefinition {
  id: string;
  name: string;
  /** Where a signed-in person lands. */
  homePath: string;
  /** Curated notebooks and their Qdrant collections. */
  systemCollections: 'all' | 'none';
  /** Public listings: projects, notebooks, recipes, agents, prompts. */
  publicContent: boolean;
  /** Party roles, Landesverband projects, the system project, Sherpa id. */
  partyMembership: boolean;
  /** Daily AI quota and storage limit per account. */
  metered: boolean;
  /** Ids from `../auth/loginProviders`. */
  loginProviderIds: readonly string[] | null;
  /** API path prefixes, matched on whole segments. */
  apiPrefixes: readonly string[] | null;
  /** Background jobs, named at their `startJob` call in `apps/api/server.ts`. */
  jobs: readonly string[] | null;
  /**
   * Route patterns of the web app, spelled as in `apps/web/src/config/routes.ts`.
   * Tiles, search entries and menu items follow from the path they link to.
   */
  webPaths: readonly string[] | null;
  settingsTabs: readonly string[] | null;
  /** Tool names of the chat loop. */
  chatTools: readonly string[] | null;
  chatIntents: readonly ChatIntentId[] | null;
  agentIds: readonly string[] | null;
}

export const PRODUCTS = [
  {
    id: 'gruenerator',
    name: 'Grünerator',
    homePath: '/start',
    systemCollections: 'all',
    publicContent: true,
    partyMembership: true,
    metered: false,
    loginProviderIds: null,
    apiPrefixes: null,
    jobs: null,
    webPaths: null,
    settingsTabs: null,
    chatTools: null,
    chatIntents: null,
    agentIds: null,
  },
  {
    id: 'greendesk',
    name: 'Greendesk',
    homePath: '/chat',
    systemCollections: 'none',
    publicContent: false,
    partyMembership: false,
    metered: true,
    loginProviderIds: ['greendesk'],
    apiPrefixes: [
      '/health',
      '/api/health',
      '/api/auth/v2',
      '/api/auth/init',
      '/api/auth/login',
      '/api/auth/logout',
      '/api/auth/error',
      '/api/auth/profile',
      '/api/auth/locale',
      '/api/auth/delete-account',
      '/api/auth/groups',
      '/api/auth/notebook',
      '/api/auth/notebook-collections',
      '/api/auth/custom_prompts',
      '/api/auth/saved_prompts',
      '/api/chat-graph',
      '/api/chat-service',
      '/api/chat/tool-approvals',
      '/api/voice/realtime',
      '/api/voice/tts',
      '/api/mcp',
      '/api/mcp-apps',
      '/api/nextcloud',
      '/api/internal/wolke-watch',
      '/api/documents',
      '/api/docs',
      '/api/sheets',
      '/api/presentations',
      // Images on slides: upload, library and the file itself.
      '/api/media',
      '/api/share',
      '/api/boards',
      '/api/board-comments',
      '/api/board-activity',
      '/api/board-subscriptions',
      '/api/board-attachments',
      '/api/board-card-documents',
      '/api/schedule-polls',
      '/api/exports',
      '/api/markdown',
      '/api/crawl-url',
      '/api/text-forms',
      '/api/user-library',
      '/api/skills',
      '/api/agents',
      '/api/user-agents',
      '/api/global-search',
      '/api/users',
      '/api/notifications',
      '/api/comments',
      '/api/memory',
      '/api/privacy',
      '/api/trash',
      '/api/item-usage',
      '/api/recent-activity',
      '/api/content',
      '/api/content-reports',
      '/api/support',
      '/api/rate-limit',
      '/api/usage',
    ],
    jobs: [
      'memoryRecorder',
      'exportCleanup',
      'uploadsCleanup',
      'notebookLinkCleanup',
      'trashPurge',
      'temporaryThreadSweeper',
      'supportThreadSweeper',
      'notificationCleanup',
      'modelLatencyRollup',
      'modelLatencyCleanup',
      'documentIngest',
      'collabSearchIndex',
      'documentMeta',
      'cardDueReminder',
      'schedulePollSweeper',
    ],
    webPaths: [
      '/',
      '/startseite',
      '/chat/:threadSlug?',
      '/chat/geteilt/:threadSlug',
      '/projekte',
      '/projekte/:idOrSlug',
      '/join-group/:joinToken',
      '/projekte/rezept/neu',
      '/projekte/rezept/:mention/bearbeiten',
      '/notebooks',
      '/notebooks/neu',
      '/notebooks/:id/bearbeiten',
      '/notebooks/meine',
      '/notebooks/meine/neu',
      '/notebooks/:idOrSlug',
      '/docs',
      '/docs/:id',
      '/office/:id',
      '/boards/public/:id',
      '/boards/:id',
      '/document/:id',
      '/documents/:documentId',
      '/meetings/termine',
      '/meetings/termine/neu',
      '/termine/:token',
      '/termine/:token/bearbeiten',
      '/papierkorb',
      '/suche',
      '/settings',
      '/settings/:tab',
      '/login',
      '/register',
      '/impressum',
      '/datenschutz',
      '/nutzungsbedingungen',
      '/ki-transparenz',
      '/support',
      '*',
    ],
    settingsTabs: [
      'allgemein',
      'konto',
      'personalisierung',
      'erinnerungen',
      'benachrichtigungen',
      'datenschutz',
      'konnektoren',
      'wolke',
      'support',
    ],
    chatTools: [
      'web_search',
      'scrape_url',
      'website_erkunden',
      'expand_attachment',
      'summarize',
      'dokumente_lesen',
      'find_content',
      'search_threads',
      'documents',
      'read_document',
      'edit_document',
      'edit_document_text',
      'create_document',
      'create_sheet',
      'read_sheet',
      'edit_sheet',
      'create_presentation',
      'read_presentation',
      'edit_presentation',
      'tabelle_auswerten',
      'create_board',
      'boards_tasks',
      'terminumfragen_lesen',
      'terminumfrage_anlegen',
      'terminumfrage_bearbeiten',
      'terminumfrage_antworten',
      'terminumfrage_teilen',
      'terminumfrage_festlegen',
      'terminumfrage_loeschen',
      'read_artifact',
      'groups',
      'notebooks',
      'notebook_quellen',
      'cloud_files',
      'memory',
      'recipes',
      'rezept_laden',
      'ask_human',
      'product_knowledge',
    ],
    chatIntents: [
      'research',
      'web',
      'scrape_url',
      'chat_history',
      'summary',
      'save_as_doc',
      'modify_doc',
      'edit_current_doc',
      'share_doc',
      'create_sheet',
      'edit_sheet',
      'create_presentation',
      'modify_board',
      'edit_current_board',
      'artifact',
      'produktion',
      'direct',
      'greeting',
      'agentic',
    ],
    // The editor agents answer in the side chat of an open document.
    agentIds: [
      'gruenerator-universal',
      'gruenerator-docs-editor',
      'gruenerator-sheets-editor',
      'gruenerator-presentations-editor',
      'gruenerator-boards-editor',
    ],
  },
] as const satisfies readonly ProductDefinition[];

export type ProductId = (typeof PRODUCTS)[number]['id'];

const PRODUCT_BY_ID = new Map<string, ProductDefinition>(PRODUCTS.map((p) => [p.id, p]));

export function getProduct(id: ProductId): ProductDefinition {
  // Non-null by construction: `ProductId` is derived from the same array.
  return PRODUCT_BY_ID.get(id) as ProductDefinition;
}

export function isAllowed(list: readonly string[] | null, value: string): boolean {
  return list === null || list.includes(value);
}

/** Neutral words for a product outside the party. „Wolke“ and „Cloud“ are both feminine. */
const NEUTRAL_WORDS: readonly (readonly [RegExp, string])[] = [
  [/\bwolke\.netzbegruenung\.de\b/g, 'cloud.example.org'],
  [/\bGrünen? Wolke\b/g, 'Nextcloud'],
  [/\bWolke\b/g, 'Cloud'],
];

const BARE_PREPOSITION: Record<string, string> = { im: 'in', zum: 'zu', beim: 'bei' };

/**
 * A text written for the Grünerator, in the words of `product`. Its own text
 * stays as it is. Only for our copy: a file name or a person's text must not
 * pass through, which is why the tagged form leaves the inserted values alone.
 */
export function inProductWords(product: ProductDefinition, text: string): string {
  if (product.partyMembership) return text;
  const { name } = product;
  return NEUTRAL_WORDS.reduce((out, [word, neutral]) => out.replace(word, neutral), text)
    .replace(
      /\b(im|zum|beim) Grünerator\b/g,
      (_, prep: string) => `${BARE_PREPOSITION[prep]} ${name}`
    )
    .replace(/\b(vom|des) Grünerators?\b/g, `von ${name}`)
    .replace(/\b(?:[Dd](?:er|en|em)) Grünerator\b/g, name)
    .replace(/\bGrünerator\b/g, name);
}

/** The function and template tag a host builds for its product. */
export function createProductText(product: ProductDefinition) {
  return (text: string | TemplateStringsArray, ...values: unknown[]): string =>
    typeof text === 'string'
      ? inProductWords(product, text)
      : text.reduce(
          (out, part, i) =>
            `${out}${i > 0 ? String(values[i - 1]) : ''}${inProductWords(product, part)}`,
          ''
        );
}
