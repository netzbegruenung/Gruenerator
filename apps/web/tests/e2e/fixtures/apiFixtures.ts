/**
 * Fester Datenstand für die Barrierefreiheits-Lane.
 *
 * Warum überhaupt: die Lane prüfte `/boards` datenabhängig — zwei Läufe
 * DERSELBEN Fassung ergaben 782 vs. 834 Vorkommen, und ein Nicht-Befund von
 * `nested-interactive` bedeutete nichts, weil das Board leer war. Eine Lane,
 * deren Ergebnis vom Zufallszustand einer Datenbank abhängt, kann nie
 * Required Check werden.
 *
 * Warum `page.route()` und kein echtes Backend: der Auth-Bypass ist rein
 * clientseitig (siehe Kommentar in `a11y.spec.ts`), die Seite braucht also
 * ohnehin keinen Server. Damit fällt in CI beides weg — das leere Secret
 * `DEV_AUTH_BYPASS_TOKEN` und die Service-Container für Postgres/Redis/API.
 *
 * Bewusst schmal: gemockt wird nur, was ein Prüfziel hat. Alles andere
 * beantworten wir mit einer leeren, aber wohlgeformten Hülle — eine Seite im
 * Leerzustand ist ein gültiges Prüfziel, eine Seite im Fehlerzustand wäre es
 * auch, aber nicht reproduzierbar.
 */
import {
  type Abrechnung,
  type AntragsgruenSiteListResponse,
  type ConventionDetail,
  type EntityResult,
  type ExplainableDto,
  type FriendLatestResponse,
  type FriendLvPostsResponse,
  type FriendSettingsResponse,
  type FriendsListResponse,
  type GetUserActivityResponseDto,
  type GetUserUsageResponseDto,
  type KeywordArticlesResult,
  type MarketplaceListResponse,
  type MediathekResponse,
  type MailInboxMessage,
  type MailInboxMessages,
  type MailInboxOverview,
  type Meeting,
  type MonitorSnapshot,
  type NotebookOverviewResponse,
  type NuudelPollListResponse,
  type OfficeResponse,
  type PodcastDto,
  type PollData,
  type ResolveSharedThreadResponse,
  type SchedulePoll,
  type SiteListItem,
  type TrashListResponse,
  type UserProfile,
  type VideoAiProjectDto,
  type WhatHappenedResult,
  type WrappedIndexResponse,
  type WrappedLv,
  type WrappedMe,
} from '@gruenerator/contracts';
import { type Page, type Route } from '@playwright/test';

/** Steht nur in der Profil-Antwort, nicht in der Sitzung des Dev-Bypass. */
export const PROFIL_BENUTZERNAME = 'pruef.nutzer';

/** Dieselbe Person wie die Bypass-Sitzung (`buildE2EBypassAuthData` in `useAuth.ts`). */
/** Eine Rolle mit eigener Seite (`/rolle/gruene-berlin`). */
const eigeneRollen = {
  success: true,
  userDefaults: {
    profile: {
      roles: [
        {
          ebene: 'land',
          rolle: 'Mitarbeiter*in Landesgeschäftsstelle',
          bundesland: 'Berlin',
        },
      ],
    },
  },
};

const eigenesProfil = {
  success: true,
  user: {
    id: '00000000-0000-4000-a000-000000000001',
    email: 'dev@gruenerator.de',
    username: PROFIL_BENUTZERNAME,
    display_name: 'Test User',
    avatar_robot_id: 1,
    beta_features: { workplace: true },
    user_defaults: {},
    locale: 'de-DE',
    default_startpage: 'chat',
    start_layout: 'combined',
    feedback_button: 'text',
    reduce_motion: false,
    reduce_transparency: false,
    show_skip_link: true,
    show_page_elements: false,
    ai_consent_at: '2026-01-01T00:00:00.000Z',
    sharepic_quality_consent: false,
    groups_enabled: true,
    custom_generators: true,
    database_access: true,
    collab: true,
    notebook: true,
    sharepic: true,
    anweisungen: true,
    labor_enabled: true,
    sites_enabled: true,
    chat: true,
    interactive_antrag_enabled: true,
    vorlagen: true,
    video_editor: true,
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
  },
} satisfies { success: true; user: UserProfile };

/** Das PDF-Dokument der Lane: zwei leere Seiten, ein Textfeld. */
export const PDF_FIXTURE_ID = '55555555-5555-4555-8555-555555555555';
export const PDF_SEITE_1 = '66666666-6666-4666-8666-666666666661';
export const PDF_SEITE_2 = '66666666-6666-4666-8666-666666666662';

/** Dieselbe Gestalt wie `PdfEdits` (`@gruenerator/contracts`): gesät per `seedPdfYdoc`. */
export const pdfEdits = {
  v: 1,
  pages: [PDF_SEITE_1, PDF_SEITE_2].map((id, index) => ({
    id,
    source: 'blank',
    index,
    rotation: 0,
    width: 595,
    height: 842,
  })),
  items: [],
  fields: [
    {
      id: 'feld-name',
      origin: 'acroform',
      name: 'name',
      label: 'Name',
      kind: 'text',
      options: [],
      pageId: PDF_SEITE_1,
      box: { x: 60, y: 80, w: 200, h: 24 },
    },
  ],
  fieldStates: {},
  signatures: {},
};

/** Feste ID, damit die Route in `ROUTES` und der Mock dieselbe Karte meinen. */
export const FIXTURE_BOARD_ID = '11111111-1111-4111-8111-111111111111';

const NUTZER_ID = '00000000-0000-4000-a000-000000000001';
const ZEITPUNKT = '2026-01-15T10:00:00.000Z';

// Dieselben IDs wie `FIELD_IDS` in features/boards/types.ts: `useBoardState` und
// die Karten lesen Titel und Spalte nur über sie — mit eigenen IDs bliebe jede
// Karte „Unbenannt" und alle landeten in einer Spalte.
const STATUS_FELD_ID = 'field-status';
const TITEL_FELD_ID = 'field-title';

/** Genau eine Karte je Spalte: mehr prüft dieselben Komponenten noch einmal. */
export const KARTEN = [
  { id: 'karte-1', titel: 'Antrag zur Verkehrswende schreiben', status: 'offen' },
  { id: 'karte-2', titel: 'Pressemitteilung abstimmen', status: 'in-arbeit' },
  { id: 'karte-3', titel: 'Kreisverband informieren', status: 'erledigt' },
];

const boardDocument = {
  id: FIXTURE_BOARD_ID,
  title: 'Prüf-Board',
  created_by: NUTZER_ID,
  last_edited_by: NUTZER_ID,
  document_subtype: 'boards',
  permissions: { [NUTZER_ID]: { level: 'owner', granted_at: ZEITPUNKT } },
  is_public: false,
  is_deleted: false,
  created_at: ZEITPUNKT,
  updated_at: ZEITPUNKT,
  creator_name: 'Test User',
  content: { board_type: 'kanban' },
  description: null,
};

/** Real card shapes so the Office audit covers the library, not only its empty state. */
const officeResponse = {
  items: [
    {
      id: '22222222-2222-4222-8222-222222222222',
      title: 'Prüf-Dokument',
      document_subtype: 'blank',
      content: '<p>Antrag zur Verkehrswende</p>',
    },
    {
      id: '33333333-3333-4333-8333-333333333333',
      title: 'Prüf-Tabelle',
      document_subtype: 'sheets',
      content: '',
    },
    {
      id: '44444444-4444-4444-8444-444444444444',
      title: 'Prüf-Präsentation',
      document_subtype: 'presentations',
      content: '',
    },
    {
      id: FIXTURE_BOARD_ID,
      title: boardDocument.title,
      document_subtype: 'boards',
      content: JSON.stringify(boardDocument.content),
    },
  ].map((item) => ({
    ...item,
    updated_at: ZEITPUNKT,
    creator_name: 'Test User',
    access_type: 'owner' as const,
    group_shares: [],
  })),
  total: 4,
  limit: 50,
  offset: 0,
  hasMore: false,
} satisfies OfficeResponse;

const SITES_PUBLIC_ORIGIN = 'https://sites.example.org';

/** One website: in the library below, and what the Sites pages read from `/api/sites`. */
const PRUEF_SITE = {
  id: 's1',
  subdomain: 'pruef-site',
  site_title: 'Prüf-Site',
  is_published: true,
  last_published: ZEITPUNKT,
  moderation: 'ok',
  updated_at: ZEITPUNKT,
  profile_image: null,
  preview: null,
  theme: 'hell',
  role: 'admin',
  group: null,
  is_creator: true,
} satisfies SiteListItem;

const eigeneSites = { sites: [PRUEF_SITE], public_origin: SITES_PUBLIC_ORIGIN, limit: 3 };

/**
 * The Workplace library (`/workplace`): the same office cards, as the Mediathek
 * lists them with `office=1`, so the audit covers their menus, not an empty grid.
 * The website comes second, as the API sends it to accounts that may see Sites.
 */
const mediathekResponse = {
  items: [
    ...officeResponse.items.map((item) => ({ ...item, kind: 'office' as const })),
    { ...PRUEF_SITE, kind: 'site' as const, public_origin: SITES_PUBLIC_ORIGIN },
  ],
  total: officeResponse.total + 1,
  limit: 50,
  offset: 0,
  hasMore: false,
} satisfies MediathekResponse;

/**
 * Die drei Editoren unter `/office/:id` (Text, Tabelle, Präsentation), wie
 * `CollabDocRoute` sie über `/api/docs/resolve/:id` auflöst. `can_edit`, damit
 * die Lane die Bearbeitungsleisten misst und nicht die Lesezugriff-Ansicht.
 * Den Inhalt liefert der Hocuspocus-Ersatz in `a11y.spec.ts`.
 */
export const OFFICE_EDITOREN = [
  ...officeResponse.items,
  // Der PDF-Editor steht nicht in der Bibliothek (`officeResponse`), wird aber
  // über dieselbe Auflösung geöffnet. Seiten und Formularfeld liefert
  // `pdfEdits` im Hocuspocus-Ersatz, der Dateiinhalt entfällt (leere Seiten).
  {
    id: PDF_FIXTURE_ID,
    title: 'Prüf-PDF',
    document_subtype: 'pdf',
    content: '',
  },
]
  .filter((item) => item.document_subtype !== 'boards')
  .map((item) => ({
    id: item.id,
    title: item.title,
    document_subtype: item.document_subtype,
    created_by: NUTZER_ID,
    permissions: { [NUTZER_ID]: { level: 'owner', granted_at: ZEITPUNKT } },
    is_public: false,
    is_deleted: false,
    created_at: ZEITPUNKT,
    updated_at: ZEITPUNKT,
    content: '',
    can_edit: true,
  }));

/** `/papierkorb`: echte Zeilen statt Leerzustand, drei Arten (`trashListResponseSchema`). */
const trashResponse = {
  items: (
    [
      {
        kind: 'collaborative_document',
        id: 'papier-1',
        title: 'Antrag Verkehrswende',
        subtype: 'blank',
      },
      { kind: 'chat_thread', id: 'papier-2', title: 'Dein Tag · 3. Dez.', subtype: null },
      { kind: 'podcast', id: 'papier-3', title: 'Die Verkehrswende', subtype: null },
    ] as const
  ).map((item) => ({
    ...item,
    deletedAt: '2026-12-01T10:00:00.000Z',
    purgeAt: '2026-12-31T10:00:00.000Z',
  })),
  nextCursor: null,
} satisfies TrashListResponse;

/** `/friends`: die Kacheln von Groala und Soli. */
const friends = {
  friends: (['social', 'assistenz'] as const).map((id) => ({
    id,
    threadId: null,
    slugSuffix: null,
    threadTitle: null,
    unread: false,
    lastMessageAt: null,
    proactive: true,
    pausedReason: null,
  })),
} satisfies FriendsListResponse;
const friendGrundlage = {
  proactive: true,
  email: false,
  runHour: null,
  tone: 'locker' as const,
  readBoards: true,
  readCalendar: false,
  cloudFolders: [],
  connectorId: null,
  pausedReason: null,
};
const friendGroala = {
  ...friendGrundlage,
  friendId: 'assistenz',
  push: true,
  weekdays: [1, 2, 3, 4, 5],
  lagebild: true,
  partyNews: true,
  recap: true,
  hints: true,
} satisfies FriendSettingsResponse;
const friendSoli = {
  ...friendGrundlage,
  sharepic: false,
  anniversaries: true,
  landesverband: null,
  platforms: ['instagram'],
  postsFor: null,
  account: null,
} satisfies FriendSettingsResponse;
/** Groalas Karte zeigt nur das Briefing von heute (Berlin). */
const friendLatestGroala = {
  today: 'posted',
  latest: {
    day: new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date()),
    briefing: {
      intro: 'Heute sind vier Aufgaben fällig.',
      sections: [
        {
          title: 'Auf deinen Boards',
          items: ['Flyer freigeben', 'Infostand anmelden', 'Plakate kleben', 'Rede kürzen'].map(
            (title, i) => ({ title, detail: 'heute fällig · Wahlkampf KV', url: `/boards/b${i}` })
          ),
          note: null,
        },
        {
          title: 'In deinem Kalender',
          items: [],
          note: 'Deinen Kalender konnte ich heute nicht lesen.',
        },
      ],
      recap: null,
    },
  },
} satisfies FriendLatestResponse;
const friendLvPosts = {
  posts: [
    {
      id: 'lv-1',
      url: 'https://example.org/p/lv-1',
      caption: 'Mehr Züge für die Fläche: Wir wollen, dass jeder Ort stündlich erreichbar ist.',
      publishedAt: '2026-12-31T08:00:00Z',
      imagePath: null,
      account: 'gruenebayern',
      landesverband: 'Bayern',
    },
  ],
} satisfies FriendLvPostsResponse;

/** `/friends`: Artikel-Grundform (`monitorArticleSchema`). */
const MONITOR_ARTIKEL = [
  {
    url: 'https://example.org/verkehrswende',
    title: 'Verkehrswende: Länder fordern mehr Geld für den Nahverkehr',
    source: 'example.org',
    publishedAt: ZEITPUNKT,
    excerpt: 'Die Länder dringen auf eine höhere Finanzierung des Nahverkehrs.',
    locale: 'de' as const,
    topics: { mobilitaet: 0.8 },
    primaryTopic: 'mobilitaet' as const,
  },
  {
    url: 'https://example.org/klima',
    title: 'Klimaschutz: Neue Zahlen zum Ausbau der Erneuerbaren',
    source: 'example.org',
    publishedAt: ZEITPUNKT,
    excerpt: 'Der Ausbau der Windkraft liegt über dem Plan.',
    locale: 'de' as const,
    topics: { klima: 0.9 },
    primaryTopic: 'klima' as const,
  },
];

/** `/friends`: `GET /api/monitor/latest` — Themen, Keywords, X-Trends. */
const monitorSnapshot = {
  id: 'snapshot-1',
  createdAt: ZEITPUNKT,
  topics: [
    { topic: 'mobilitaet', score: 0.8, articleCount: 12, topArticles: [MONITOR_ARTIKEL[0]] },
    { topic: 'klima', score: 0.7, articleCount: 9, topArticles: [MONITOR_ARTIKEL[1]] },
  ],
  keywords: [
    { keyword: 'Nahverkehr', count: 14, topic: 'mobilitaet' },
    { keyword: 'Windkraft', count: 9, topic: 'klima' },
  ],
  socialTrends: [{ rank: 1, name: 'Verkehrswende', url: 'https://example.org/trend' }],
  totalArticles: 21,
  sources: ['example.org'],
  articlesByLocale: { de: 21, at: 0 },
} satisfies MonitorSnapshot;

/** `/friends`: „Heute wichtig" (`keywordArticlesResponseSchema`). */
const keywordArticles = {
  keywords: ['Nahverkehr', 'Windkraft'],
  articles: MONITOR_ARTIKEL.map((a) => ({ ...a, matchedKeywords: ['Nahverkehr'] })),
} satisfies KeywordArticlesResult;

/** `/friends`: „Über die Grünen" (`entityResultsResponseSchema`). */
const entityGruene = {
  entity: { id: 'gruene', label: 'Die Grünen' },
  count: MONITOR_ARTIKEL.length,
  sources: ['example.org'],
  articles: MONITOR_ARTIKEL,
} satisfies EntityResult;

/** `/friends`: „Landesverbände" (`whatHappenedResponseSchema`). */
const whatHappened = {
  days: [
    {
      date: '2026-12-03',
      counts: { stored: 1, updated: 0 },
      articles: [
        {
          title: 'Landesverband beschließt Verkehrskonzept',
          sourceUrl: 'https://example.org/lv-konzept',
          sourceGroupId: 'gruene-de',
          sourceName: 'gruene.de',
          excerpt: 'Der Landesverband legt ein neues Konzept vor.',
          landesverband: 'hessen',
          collection: 'gruene-de-documents',
          eventType: 'stored' as const,
          publishedAt: ZEITPUNKT,
          indexedAt: ZEITPUNKT,
          syncRunUrl: null,
        },
      ],
    },
  ],
  totalCount: 1,
  sourceGroups: ['gruene-de'],
  landesverbaende: ['hessen'],
} satisfies WhatHappenedResult;

/** `/erklaert/<slug>` und `/e/<token>`: `explainableDtoSchema`, ein Bild fertig. */
const FIXTURE_EXPLAINABLE_TOKEN = '0123456789abcdef0123456789abcdef';
const explainable = {
  id: '66666666-6666-4666-8666-666666666666',
  slugSuffix: 'abc123',
  title: 'Die Verkehrswende einfach erklärt',
  status: 'ready',
  content: {
    title: 'Die Verkehrswende einfach erklärt',
    summary: 'Warum Bus, Bahn und Rad in den nächsten Jahren wichtiger werden.',
    sections: [
      {
        heading: 'Was ist die Verkehrswende?',
        paragraphs: ['Weniger Autos, mehr Bus, Bahn und Rad.'],
        image: {
          prompt: 'A bus, a train and a bicycle on a green street',
          alt: 'Bus, Bahn und Fahrrad nebeneinander',
          status: 'done',
        },
      },
      {
        heading: 'Warum jetzt?',
        paragraphs: ['Der Verkehr verursacht viele Treibhausgase.'],
      },
    ],
    keyTakeaways: ['Nahverkehr ausbauen', 'Radwege sicherer machen'],
    glossary: [{ term: 'Nahverkehr', definition: 'Busse und Bahnen für kurze Strecken.' }],
    sources: [{ index: 1, title: 'Beschluss zur Verkehrswende', url: null }],
  },
  shareMode: 'public',
  shareToken: FIXTURE_EXPLAINABLE_TOKEN,
  isOwner: true,
  createdAt: ZEITPUNKT,
  updatedAt: ZEITPUNKT,
} satisfies ExplainableDto;

/** `/podcast/<slug>`: `podcastDtoSchema`, fertig; Slug = Titel + Suffix, sonst leitet die Seite um. */
const podcast = {
  id: '55555555-5555-4555-8555-555555555555',
  slugSuffix: 'abc123',
  title: 'Die Verkehrswende',
  status: 'ready',
  error: null,
  script: {
    turns: [
      { speaker: 'a', text: 'Heute sprechen wir über die Verkehrswende.' },
      { speaker: 'b', text: 'Sie bedeutet vor allem mehr Bus, Bahn und Rad.' },
    ],
  },
  durationSeconds: 95,
  mediaId: '77777777-7777-4777-8777-777777777777',
  shareToken: 'pruef-token',
  voices: { a: '1885', b: '1887' },
  createdAt: ZEITPUNKT,
} satisfies PodcastDto;

/** Ein 1×1-PNG für `<img>`-Anfragen (Erklärbild, Vorschau): JSON würde als kaputtes Bild enden. */
const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64'
);

/** `/share/<token>`: `ShareApiResponse` aus `SharedMediaPage.tsx`, ein fertiges Bild. */
const sharedMedia = {
  success: true,
  share: { title: 'Prüf-Sharepic', mediaType: 'image', sharerName: 'Test User', status: 'ready' },
};

const emptyMarketplace = { sections: [] } satisfies MarketplaceListResponse;

export const boardState = {
  id: FIXTURE_BOARD_ID,
  title: 'Prüf-Board',
  boardType: 'kanban',
  fields: [
    { id: TITEL_FELD_ID, name: 'Titel', type: 'text', typeOptions: {}, order: 0 },
    {
      id: STATUS_FELD_ID,
      name: 'Status',
      type: 'select',
      typeOptions: {
        options: [
          { id: 'offen', name: 'Offen', color: '#8da4bf' },
          { id: 'in-arbeit', name: 'In Arbeit', color: '#c4b08b' },
          { id: 'erledigt', name: 'Erledigt', color: '#7c9885', isDone: true },
        ],
      },
      order: 1,
    },
  ],
  rows: KARTEN.map((k) => ({
    id: k.id,
    cells: { [TITEL_FELD_ID]: k.titel, [STATUS_FELD_ID]: k.status },
    createdBy: NUTZER_ID,
    createdAt: ZEITPUNKT,
  })),
  views: [
    {
      id: 'ansicht-kanban',
      name: 'Kanban',
      layout: 'kanban',
      groupByFieldId: STATUS_FELD_ID,
      filters: [],
      sorts: [],
      fieldSettings: [
        { fieldId: TITEL_FELD_ID, visible: true },
        { fieldId: STATUS_FELD_ID, visible: true },
      ],
    },
  ],
};

async function json(route: Route, body: unknown): Promise<void> {
  await route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify(body),
  });
}

/**
 * Playwright wertet Routen in **umgekehrter** Registrierungsreihenfolge aus —
 * die zuletzt registrierte gewinnt. Deshalb steht die Auffangregel zuerst und
 * die spezifischen danach; andersherum würde die Auffangregel alles schlucken.
 */
/**
 * Was jede Seite des Editors ruhig stellt, ohne die API anzufassen: Banner und
 * Touren aus, react-scan blockiert. `installApiFixtures` baut darauf auf; ein
 * Test gegen den echten Dev-Stack nimmt nur das hier.
 */
export async function quietEditorChrome(page: Page): Promise<void> {
  await page.addInitScript(() => {
    // Der Schlüssel, den das Banner in `index.html` wirklich liest. Die drei
    // Namen in `pageHelpers.ts` (`cookie-consent`, `gruenerator_cookie_consent`,
    // `cookieConsent`) trafen keinen davon — dort fällt es nicht auf, weil die
    // Hilfsfunktion den Knopf zusätzlich anklickt.
    localStorage.setItem('termsAccepted', 'true');

    // Die Onboarding-Touren (driver.js) starten sonst von selbst und schieben
    // ein Popover über die Seite — mitten in die Messung. Das ist der Grund
    // für die wechselnden `color-contrast`-Funde in CI: gemeldet wurde
    // `.driver-popover-next-btn` und die Flächen der Tour, nicht die Route.
    // Lokal fiel es nicht auf, weil die Tour dort schon durch war, bevor axe
    // lief; auf einem ausgelasteten Runner erscheint sie mittendrin.
    //
    // Die Schlüssel stehen in `src/features/tours/tourState.ts`. Sie hier zu
    // setzen heißt NICHT, dass die Tour barrierefrei ist — sie ist eine
    // Überlagerung und gehört als solche geprüft (siehe OVERLAYS in
    // a11y.spec.ts), nicht zufällig und halb eingeblendet über einer anderen
    // Messung.
    for (const key of [
      'gruenerator-workplace-tour-v2',
      'gruenerator-tour-docs-v1',
      'gruenerator-tour-sheets-v1',
      'gruenerator-tour-presentations-v1',
      'gruenerator-tour-canvas-v1',
      'gruenerator-tour-projekte-v1',
      'gruenerator-tour-studio-v1',
    ]) {
      localStorage.setItem(key, 'done');
    }
  });

  // react-scan wird in `index.html` auf JEDEM localhost-Host von unpkg
  // nachgeladen — also auch in CI. Sein Overlay-Knopf hat keinen
  // zugänglichen Namen und erschien als `button-name`-Verstoß auf allen 19
  // Routen. Das ist Werkzeug, nicht Oberfläche: in Produktion lädt es nie.
  // Blockieren statt ausschließen, damit die Lane nebenbei auch nicht mehr
  // davon abhängt, dass unpkg.com erreichbar ist.
  await page.route('**/react-scan/**', (route) => route.abort());
}

/**
 * Grünerator Wrapped (`/wrapped`, `/wrapped/berlin`). Die Antworten sind so
 * gefüllt, dass jede Folie der Vorlage (`stories/generalStory.ts`, `lvStory.ts`)
 * erscheint: Jahr, Werkzeuge, Verbrauch, Quiz, persönliches Kapitel; beim LV
 * Themen, Begriffe, Personen, Match und Quiz.
 */
const WRAPPED_MONTHS = [
  '2026-01',
  '2026-02',
  '2026-03',
  '2026-04',
  '2026-05',
  '2026-06',
  '2026-07',
  '2026-08',
  '2026-09',
  '2026-10',
  '2026-11',
];

export const WRAPPED_INDEX = {
  edition: '2026',
  from: '2026-01-01',
  to: '2026-12-01',
  usageFrom: '2026-08-11',
  stories: [
    { lvId: 'berlin', name: 'Berlin' },
    { lvId: 'bayern', name: 'Bayern' },
  ],
  platform: {
    edition: '2026',
    computedAt: '2026-12-01T06:00:00.000Z',
    works: [
      { kind: 'chats', count: 5200 },
      { kind: 'documents', count: 1900 },
      { kind: 'designs', count: 760 },
      { kind: 'ai_images', count: 410 },
    ],
    year: {
      requests: 48210,
      activeUsers: 612,
      monthly: WRAPPED_MONTHS.map((month, i) => ({
        month,
        chat: 1800 + i * 400,
        generators: 600 - i * 40,
      })),
      formats: [
        { format: 'chat', count: 30100 },
        { format: 'notebook', count: 9100 },
        { format: 'social', count: 4300 },
      ],
      tools: [
        { tool: 'sharepic', count: 2100 },
        { tool: 'dokument', count: 900 },
        { tool: 'websuche', count: 1500 },
      ],
      tiers: [
        { top: 10, minRequests: 220 },
        { top: 25, minRequests: 90 },
      ],
      footprint: { energyWh: 18000, emissionsG: 6200 },
    },
    usage: {
      since: '2026-08-11',
      activeUsers: 480,
      requests: 21300,
      images: 410,
      transcriptions: 130,
      searches: 2900,
      byFeature: [
        { feature: 'chat', requests: 14000 },
        { feature: 'notebook', requests: 4100 },
        { feature: 'sharepic', requests: 1300 },
      ],
      energyWh: 9100,
      emissionsG: 3100,
      measuredShare: 0.82,
    },
    quizzes: {
      feature: { kind: 'pick', options: ['chat', 'notebook', 'sharepic'], answer: 0 },
      energy: { kind: 'estimate', options: [2000, 9100, 30000], answer: 1 },
      format: null,
      tool: { kind: 'pick', options: ['sharepic', 'bild', 'dokument'], answer: 0 },
    },
  },
} satisfies WrappedIndexResponse;

export const WRAPPED_ME = {
  edition: '2026',
  firstName: 'Lena',
  works: {
    chats: 41,
    user_messages: 220,
    assistant_words: 31000,
    documents: 12,
    designs: 9,
    ai_images: 4,
    subtitled_videos: 1,
    deep_research: 2,
  },
  year: {
    requests: 420,
    memberSince: '2026-02-03',
    activeDays: 64,
    strongestMonth: { month: '2026-10', requests: 96 },
    longestStreak: { days: 9, start: '2026-10-05', end: '2026-10-13' },
    hours: Array.from({ length: 24 }, (_, h) => (h >= 8 && h <= 18 ? 30 : 4)),
    weekdays: [80, 90, 70, 60, 50, 20, 10],
    formats: [
      { format: 'chat', count: 300 },
      { format: 'notebook', count: 90 },
    ],
    tools: [
      { tool: 'sharepic', count: 40 },
      { tool: 'dokument', count: 12 },
    ],
  },
  usage: {
    since: '2026-08-11',
    requests: 230,
    activeDays: 40,
    busiestDay: { day: '2026-10-09', requests: 31 },
    byFeature: [
      { feature: 'chat', requests: 150 },
      { feature: 'notebook', requests: 60 },
    ],
    energyWh: 41,
    emissionsG: 14,
  },
  quiz: null,
  toolQuiz: { kind: 'pick', options: ['sharepic', 'bild', 'dokument'], answer: 0 },
} satisfies WrappedMe;

export const WRAPPED_LV = {
  edition: '2026',
  computedAt: '2026-12-01T06:00:00.000Z',
  lvId: 'berlin',
  name: 'Berlin',
  totals: { documents: 940, dated: 880, party: 610, fraktion: 330 },
  monthly: WRAPPED_MONTHS.map((month, i) => ({ month, count: 50 + i * 12 })),
  strongestMonth: { month: '2026-09', count: 170 },
  busiestDay: { day: '2026-09-14', count: 23 },
  topics: [
    { topic: 'mobilitaet', count: 140, share: 0.16, baselineShare: 0.09 },
    { topic: 'wohnen', count: 120, share: 0.14, baselineShare: 0.08 },
    { topic: 'klima', count: 100, share: 0.12, baselineShare: 0.15 },
  ],
  standout: { topic: 'mobilitaet', share: 0.16, baselineShare: 0.09 },
  terms: [
    { word: 'Radschnellweg', count: 31, lift: 6.2 },
    { word: 'Mietendeckel', count: 24, lift: 4.8 },
    { word: 'Kiez', count: 19, lift: 3.9 },
  ],
  persons: [
    { person: 'Bettina Jarasch', count: 34 },
    { person: 'Werner Graf', count: 21 },
  ],
  match: {
    lvId: 'hamburg',
    name: 'Hamburg',
    similarity: 0.91,
    shared: ['mobilitaet', 'wohnen'],
    words: ['Quartier', 'Verkehrswende'],
  },
  quizzes: {
    month: { kind: 'pick', options: ['2026-03', '2026-09', '2026-11'], answer: 1 },
    topic: { kind: 'pick', options: ['mobilitaet', 'wohnen', 'klima'], answer: 0 },
    term: { kind: 'pick', options: ['Radschnellweg', 'Kiez', 'Mietendeckel'], answer: 0 },
    match: { kind: 'pick', options: ['hamburg', 'bayern', 'sachsen'], answer: 0 },
  },
} satisfies WrappedLv;

/**
 * Datenstand für die Routen mit Parametern (`a11yRoutes.ts`). Jede dieser
 * Seiten zeigt unter der Auffangregel „nicht gefunden", einen Leerzustand oder
 * stürzt ab (`undefined.length`); mit diesen Antworten rendert sie den Inhalt,
 * den `GEMESSEN[].inhalt` vor der Messung zusichert. Die Adressen in den
 * Schlüsseln müssen zu den `url`-Einträgen dort passen.
 */
const PROJEKT_ID = '88888888-8888-4888-8888-888888888888';

const pruefAgent = {
  success: true,
  agent: {
    id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',
    identifier: 'pruef-agent',
    title: 'Prüf-Agent',
    description: 'Beschreibung des Prüf-Agents',
    systemRole: 'Du hilfst bei Pressetexten.',
    avatar: '✨',
    backgroundColor: '#316049',
    tags: ['Presse'],
    model: 'mistral-large-latest',
    provider: 'mistral',
    params: { max_tokens: 2000, temperature: 0.5 },
    openingMessage: 'Hallo!',
    openingQuestions: ['Schreibe eine Pressemitteilung'],
    locale: 'de-DE',
    author: 'Test User',
    slugSuffix: 'abc123',
  },
};

const eigeneRezepte = {
  success: true,
  forms: [
    {
      id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1',
      kind: 'custom',
      textType: null,
      mention: 'pruef-rezept',
      title: 'Prüf-Rezept',
      examples: [{ content: 'Beispieltext' }],
      styleBlock: 'Kurze Sätze.',
      model: null,
      analyzedAt: null,
      updatedAt: ZEITPUNKT,
      sharedWithGroups: [],
      sharedFromGroup: null,
      ownerName: null,
      description: 'Rezept für die Prüfung',
      iconKey: null,
      category: null,
      shareMode: 'private',
      isPublic: false,
      publicOwnership: null,
      slugSuffix: 'abc123',
    },
  ],
};

/** `agentIdentifier: null`, sonst leitet der Editor auf `/agents/<id>/edit` weiter. */
const wiederkehrendeAufgaben = {
  tasks: [
    {
      id: 'task-1',
      title: 'Wöchentlicher Pressespiegel',
      instruction: 'Fasse die Presse der Woche zusammen.',
      agentIdentifier: null,
      groupId: null,
      delivery: 'document',
      emailNotify: false,
      recurrence: { frequency: 'weekly', hour: 8, minute: 0, byweekday: [0] },
      timezone: 'Europe/Berlin',
      enabled: true,
      locale: 'de-DE',
      nextRunAt: '2026-12-14T07:00:00.000Z',
      lastRunAt: null,
      pausedReason: null,
      endsAt: null,
      createdAt: ZEITPUNKT,
    },
  ],
};

const projektDetails = {
  success: true,
  group: {
    id: PROJEKT_ID,
    name: 'Prüf-Projekt',
    description: 'Projekt für die Prüfung',
    created_by: NUTZER_ID,
    join_token: 'pruef-join',
    slug_suffix: 'abc123',
    is_system: false,
    chats_shared_default: true,
    share_policy: 'members',
    share_write_default: true,
    austausch_enabled: true,
  },
  membership: {
    role: 'admin',
    isAdmin: true,
    hidden_sidebar_cards: [],
    widget_order: [],
    show_chats_tab: false,
  },
};

const abrechnung = {
  id: 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1',
  slug: 'pruef-reise-abc123',
  titel: 'Prüf-Reise',
  status: 'entwurf',
  createdAt: ZEITPUNKT,
  updatedAt: ZEITPUNKT,
  belege: [],
  state: {
    rateKey: 'de-DE/nrw',
    stammdaten: { name: 'Test User', email: 'dev@gruenerator.de' },
    reise: {
      anlass: 'Landesparteitag',
      ziel: 'Düsseldorf',
      reisebeginn: '2026-03-06T08:00:00.000Z',
      rueckkehr: '2026-03-07T18:00:00.000Z',
    },
    fahrt: {
      bahn: { betrag: 58.9, belegVorhanden: true },
      oepnv: null,
      kfz: null,
      miete: null,
      taxi: null,
      sonstiges: null,
    },
    verpflegungAbzuege: [],
    uebernachtung: null,
    spende: 0,
  },
} as unknown as Abrechnung;

const umfragenBayern = {
  polls: [
    { institute: 'Forsa', date: '2026-12-01', parties: { GRÜNE: 14, CSU: 38 } },
    { institute: 'GMS', date: '2026-11-20', parties: { GRÜNE: 15, CSU: 37 } },
  ],
  lastElection: null,
  average: { CSU: 37.5, GRÜNE: 14.5, SPD: 9 },
  scrapedAt: '2026-12-01T10:00:00.000Z',
  parliament: 'bayern',
  diffs: { GRÜNE: 0.5 },
  trend: {
    GRÜNE: [
      { date: '2026-11-01', value: 14 },
      { date: '2026-12-01', value: 14.5 },
    ],
  },
} as unknown as PollData;

const notebookUebersicht = {
  collectionId: 'parteitage-system',
  computedAt: '2026-12-08T10:00:00.000Z',
  totals: {
    documents: 120,
    undated: 0,
    last30Days: 12,
    previous30Days: 10,
    firstPublished: '2024-01-01',
    lastPublished: '2026-12-01',
  },
  monthly: [
    { month: '2026-10', count: 8, topTopic: null },
    { month: '2026-11', count: 12, topTopic: 'klima' },
  ],
  topics: [{ topic: 'klima', count: 30, share: 0.25, trend: 'up', baselineShare: null }],
  persons: [{ person: 'Max Muster', count: 9, recentCount: 2 }],
  contentTypes: [
    { value: 'antrag', label: 'Antrag', count: 80 },
    { value: 'beschluss', label: 'Beschluss', count: 40 },
  ],
  sources: [{ value: 'ldk', label: 'LDK', count: 120 }],
  recent: [],
  instagram: [],
  terms: null,
} as unknown as NotebookOverviewResponse;

/** Der Name ergibt `pruef-notebook`, das Suffix `abc123` — sonst schreibt der Hub die Adresse um. */
const eigenesNotebook = {
  success: true,
  collection: {
    id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1',
    user_id: NUTZER_ID,
    name: 'Prüf-Notebook',
    description: 'Notebook für die Prüfung',
    custom_prompt: null,
    selection_mode: 'documents',
    auto_sync: false,
    remove_missing_on_sync: false,
    created_at: ZEITPUNKT,
    updated_at: ZEITPUNKT,
    documents: [],
    document_count: 0,
    wolke_share_links: [],
    has_wolke_sources: false,
    documents_from_wolke: 0,
    slug_suffix: 'abc123',
    share_mode: 'private',
    indexing_state: 'ready',
  },
};

/** `accessLevel: 'read'` — bei `owner`/`write` leitet die Seite auf `/chat/<slug>` weiter. */
const geteilterChat = {
  id: '99999999-9999-4999-8999-999999999991',
  slugSuffix: 'abc123',
  title: 'Prüf-Chat',
  ownerName: 'Lena Hoffmann',
  accessLevel: 'read',
  shareMode: 'authenticated',
  agentId: 'gruenerator-universal',
  createdAt: ZEITPUNKT,
  updatedAt: ZEITPUNKT,
} satisfies ResolveSharedThreadResponse;

/** `analyzing`: bei `ready` bettet die Seite den Video Editor per iframe ein. */
const kiSchnittProjekt = {
  id: '11111111-2222-4333-8444-555555555551',
  slugSuffix: 'abc123',
  title: 'Prüf-Schnitt',
  status: 'analyzing',
  error: null,
  brief: { mode: 'statement', title: 'Prüf-Schnitt', format: '9:16', style: 'talking-head-ruhig' },
  inputs: [],
  warnings: [],
  version: null,
  edl: null,
  versions: [],
  omitted: [],
  rationale: null,
  handedOff: false,
  createdAt: ZEITPUNKT,
} as unknown as VideoAiProjectDto;

/** Fertiger Schnitt mit fertigem Video: „Teilen“ zeigt Titelbild-Wahl, Post-Texte und Downloads. */
const kiSchnittFertig = {
  ...kiSchnittProjekt,
  id: '11111111-2222-4333-8444-555555555552',
  slugSuffix: 'def123',
  title: 'Prüf-Reel',
  status: 'ready',
  inputs: [
    {
      id: 'c1',
      mediaId: '11111111-2222-4333-8444-555555555553',
      role: 'footage',
      title: 'pruef.mov',
    },
  ],
  version: 1,
  edl: {
    version: 1,
    format: '9:16',
    segments: [{ unitId: 'c1.s1' }, { unitId: 'c1.s2' }],
    captions: { enabled: true, template: 'tanne' },
    overlays: [],
    music: null,
    scenes: [
      { id: 's1', name: 'Einstieg', unitIds: ['c1.s1'] },
      { id: 's2', name: 'Forderung', unitIds: ['c1.s2'] },
    ],
  },
  sentences: ['Wir brauchen den Radweg.', 'Und zwar jetzt.'].map((text, i) => ({
    unitId: `c1.s${i + 1}`,
    clipId: 'c1',
    text,
    caption: text,
    outStart: i * 3,
    outEnd: i * 3 + 3,
    reason: null,
    takes: [],
  })),
  renders: [
    {
      id: '11111111-2222-4333-8444-555555555554',
      version: 1,
      status: 'ready',
      error: null,
      videoShareToken: 'v'.repeat(8),
      coverShareToken: 'c'.repeat(8),
      postTexts: { instagram: 'Prüf-Text für den Radweg' },
      coverUnitId: 'c1.s1',
      createdAt: ZEITPUNKT,
    },
  ],
} as unknown as VideoAiProjectDto;

const parteitag = {
  id: 'p1',
  slug: 'pruef-parteitag',
  title: 'Landesdelegiertenkonferenz Prüf-Land',
  shortTitle: 'LDK Prüf',
  organizer: 'Grüne Prüf-Land',
  startsOn: '2026-03-06',
  endsOn: '2026-03-07',
  location: 'Düsseldorf',
  locked: false,
  speechCount: 1,
  reportUrl: null,
  sourceLinks: [],
  stats: {},
  speeches: [
    {
      id: 's1',
      slug: 'rede-1',
      key: 'rede-1',
      day: '2026-03-06',
      dayLabel: 'Freitag',
      listPlace: 3,
      seatType: 'frauenplatz',
      firstName: 'Anna',
      lastName: 'Beispiel',
      kv: 'KV Beispiel',
      area: 'kreis',
      contested: false,
      elected: true,
      electedPlace: 3,
      resultPercent: 88.5,
      deliveredBy: null,
      topic: 'Verkehrswende',
      durationS: 180,
      wordCount: 420,
      analysis: {
        anrede: 'Liebe Freund*innen',
        schluss: [],
        nennungen: {},
        signatur: 'x',
        wpm: 140,
        woerter: 420,
        vorgetragen: true,
      },
      reelUrl: '/api/parteitage/media/rede-1.mp4',
      posterUrl: '/api/parteitage/media/rede-1.png',
      posterSmallUrl: null,
      previewUrl: null,
    },
  ],
} as unknown as ConventionDetail;

const PRUEF_UMFRAGE_TOKEN = 'a'.repeat(32);
const pruefUmfrage: SchedulePoll = {
  title: 'Prüf-Terminumfrage',
  description: 'Wann können alle?',
  location: 'Geschäftsstelle',
  status: 'open',
  closesOn: null,
  deletedAfter: '2099-04-12',
  ownerName: 'Test User',
  options: [
    { day: '2099-01-10', startTime: '18:00', endTime: '20:00', yes: 1, no: 0 },
    { day: '2099-01-12', startTime: null, endTime: null, yes: 0, no: 1 },
  ].map((option, i) => ({
    ...option,
    id: `44444444-4444-4444-8444-44444444444${i}`,
    maybe: 0,
    isChosen: false,
  })),
  answerCount: 1,
  answers: [
    {
      id: '66666666-6666-4666-8666-666666666666',
      name: 'Freda',
      isGuest: false,
      isMine: false,
      votes: { '44444444-4444-4444-8444-444444444440': 'yes' },
    },
  ],
  myAnswer: null,
  viewer: 'owner',
  manage: { id: '33333333-3333-4333-8333-333333333333', linkAccess: 'public' },
};

const pruefMail: MailInboxMessage = {
  id: 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1',
  slugSuffix: 'pruefm',
  status: 'accepted',
  rejectReason: null,
  from: 'anna.beispiel@example.org',
  subject: 'Prüf-Mail',
  receivedAt: '2026-08-10T08:00:00.000Z',
  attachmentCount: 1,
  spamSuspect: true,
  canConfirmSender: false,
  to: 'dev-pruef2@post.example.org',
  sentAt: '2026-08-10T07:59:00.000Z',
  text: 'Wann wird der Radweg gebaut?',
  attachments: [
    {
      id: 'a2a2a2a2-a2a2-4a2a-8a2a-a2a2a2a2a2a2',
      name: 'Plan.pdf',
      mimeType: 'application/pdf',
      sizeBytes: 204800,
    },
  ],
};

const pruefMeeting: Meeting = {
  id: 'ffffffff-ffff-4fff-8fff-ffffffffff20',
  slugSuffix: 'abcd23',
  title: 'Prüf-Meeting',
  preview: 'Wir prüfen den Kontrast.',
  startedAt: ZEITPUNKT,
  durationSeconds: 5520,
  status: 'ready',
  errorStep: null,
  error: null,
  isOwner: true,
  recordingId: null,
  source: 'upload',
  step: null,
  isReviewed: false,
  hasAudio: true,
  voices: [
    { id: 's1', name: 'Mia Muster', isMe: false },
    { id: 's2', name: null, isMe: false },
  ],
  transcript: [
    { start: 65, end: 70, voice: 's1', speaker: 'Mia Muster', text: 'Fangen wir an.' },
    { start: 70, end: 75, voice: 's2', speaker: 'Stimme 2', text: 'Ich messe die Farben.' },
  ],
  analysis: {
    summary: 'Wir prüfen den Kontrast.',
    topics: [],
    decisions: [
      { id: 'ffffffff-ffff-4fff-8fff-ffffffffff21', text: 'Die Farben bleiben.', at: 65 },
    ],
    tasks: [
      {
        id: 'ffffffff-ffff-4fff-8fff-ffffffffff22',
        text: 'Farben messen',
        voice: 's2',
        person: 'Stimme 2',
        unsure: true,
        at: 70,
      },
    ],
  },
  lastExport: { boardId: '11111111-1111-4111-8111-111111111111', boardTitle: 'Prüf-Board' },
};

// `/transparenz`: ohne genug Personen zeigt die Seite nur den Datenschutz-Hinweis und keine Überschrift.
// Gleicher Stand wie in TransparenzView.vitest.tsx.
const TRANSPARENZ_FUSSABDRUCK = {
  energy_wh: 4200,
  energy_wh_low: 3100,
  energy_wh_high: 5400,
  emissions_g: 1400,
  emissions_g_low: 900,
  emissions_g_high: 1900,
  measured_share: 0.42,
  calibrated_share: 0.4,
  bounded_share: 0.18,
  covered_share: 0.93,
  image_energy_wh: 800,
  image_emissions_g: 260,
  reference_energy_wh: 9000,
  reference_emissions_g: 3200,
  unvalued_ops: { transcriptions: 12, searches: 34, speech_seconds: 480 },
  market_emissions_g: 1000,
  image_market_emissions_g: 260,
  market_backed_share: 0.3,
};

const TRANSPARENZ_RECHENWEG = {
  version: '2026-09-14',
  direct_measurement: {
    energy: 'provider-reported kWh × 1,000 = Wh' as const,
    emissions: 'provider-reported g CO2e' as const,
  },
  estimated_text: {
    formula:
      '(input_tokens × input_mwh_per_token + output_tokens × output_mwh_per_token + requests × fixed_mwh_per_request) × provider_pue / calibration_pue' as const,
    calibration_pue: 1.5,
    profiles: [
      {
        basis: 'calibrated' as const,
        input_mwh_per_token: 0.00012,
        output_mwh_per_token: 0.00048,
        fixed_mwh_per_request: 0.02,
      },
      {
        basis: 'bounded' as const,
        input_mwh_per_token: 0.0002,
        output_mwh_per_token: 0.0008,
        fixed_mwh_per_request: 0.03,
      },
    ],
  },
  emissions_formula: 'energy_kwh × grid_g_per_kwh = g CO2e' as const,
};

const transparenzNutzung = {
  success: true as const,
  days: 30,
  since: '2026-07-12',
  generated_at: '2026-08-11T09:30:00.000Z',
  min_group_size: 5,
  sufficient_data: true,
  active_users: 61,
  suppressed_days: 3,
  totals: {
    requests: 5120,
    input_tokens: 8_000_000,
    output_tokens: 1_200_000,
    total_tokens: 9_200_000,
    images: 140,
    transcriptions: 12,
    searches: 34,
    speech_seconds: 480,
  },
  footprint: TRANSPARENZ_FUSSABDRUCK,
  calculation: TRANSPARENZ_RECHENWEG,
  providers: [
    {
      provider: 'mistral',
      grid_g_per_kwh: 22,
      pue: 1.5,
      pue_estimated: true,
      energy_wh: 2600,
      emissions_g: 700,
    },
    {
      provider: 'regolo',
      grid_g_per_kwh: 270,
      pue: 1.2,
      pue_estimated: false,
      energy_wh: 1600,
      emissions_g: 900,
    },
  ],
  daily: [
    {
      day: '2026-08-09',
      active_users: 22,
      requests: 900,
      input_tokens: 500_000,
      output_tokens: 80_000,
    },
    {
      day: '2026-08-10',
      active_users: 31,
      requests: 1200,
      input_tokens: 700_000,
      output_tokens: 96_000,
    },
  ],
  byFeature: [
    {
      feature: 'chat',
      requests: 4000,
      input_tokens: 6_100_000,
      output_tokens: 900_000,
      total_tokens: 7_000_000,
      images: 0,
      transcriptions: 12,
      searches: 34,
      speech_seconds: 480,
      emissions_g: 1140,
    },
    {
      feature: 'sharepic',
      requests: 1120,
      input_tokens: 2_000_000,
      output_tokens: 200_000,
      total_tokens: 2_200_000,
      images: 140,
      transcriptions: 0,
      searches: 0,
      speech_seconds: 0,
      emissions_g: 260,
    },
  ],
  byModel: [
    {
      provider: 'mistral',
      model: 'mistral-medium-2604',
      unit: 'tokens' as const,
      requests: 4000,
      input_tokens: 6_100_000,
      output_tokens: 900_000,
      total_tokens: 7_000_000,
      ops: 0,
    },
    {
      provider: 'bfl',
      model: 'flux-2-pro',
      unit: 'images' as const,
      requests: 0,
      input_tokens: 0,
      output_tokens: 0,
      total_tokens: 0,
      ops: 140,
    },
    {
      provider: 'linkup',
      model: 'linkup-search',
      unit: 'searches' as const,
      requests: 0,
      input_tokens: 0,
      output_tokens: 0,
      total_tokens: 0,
      ops: 34,
    },
  ],
};

const pruefKalender = {
  entries: [
    {
      id: 'recording:pruef-meeting',
      source: 'recording',
      title: 'Prüf-Termin',
      allDay: false,
      // Von jetzt an gerechnet: Liste und Kalender zeigen nur, was nah ist.
      start: new Date().toISOString(),
      end: new Date(Date.now() + 3_600_000).toISOString(),
      path: '/meetings/pruef-meeting-abcd23',
      calendarId: null,
      editable: false,
    },
  ],
  unavailable: [],
  connected: [],
  subscriptions: [],
};

const PARAMETER_ROUTEN: Record<string, unknown> = {
  // Teilen-Dialoge und der Aufgaben-Editor lesen die eigenen Projekte als nacktes Array.
  '/api/auth/groups/me': [],
  '/api/transparency/usage': transparenzNutzung,
  '/api/user-agents/pruef-agent': pruefAgent,
  '/api/text-forms': eigeneRezepte,
  '/api/recurring-tasks': wiederkehrendeAufgaben,
  [`/api/auth/groups/${PROJEKT_ID}/details`]: projektDetails,
  // `groupContentResponseSchema`: jeder Eimer eine Liste, sonst stürzt die Seite an `.map`.
  [`/api/auth/groups/${PROJEKT_ID}/content`]: {
    success: true,
    content: Object.fromEntries(
      [
        'documents',
        'generators',
        'notebooks',
        'texts',
        'templates',
        'collaborative_documents',
        'system_notebooks',
        'system_agents',
        'user_agents',
        'canvas_templates',
        'group_posts',
        'recipes',
        'system_recipes',
      ].map((eimer) => [eimer, []])
    ),
  },
  [`/api/auth/groups/${PROJEKT_ID}/members`]: { success: true, members: [] },
  [`/api/auth/groups/${PROJEKT_ID}/join-requests`]: [],
  '/api/auth/groups/verify-token/pruef-join': {
    success: true,
    group: { id: PROJEKT_ID, name: 'Prüf-Projekt' },
    alreadyMember: false,
  },
  '/api/reisekosten/abrechnungen': { abrechnungen: [abrechnung] },
  '/api/reisekosten/abrechnungen/pruef-reise-abc123': abrechnung,
  // Ohne Profil bleibt der Editor im Ladezustand (`profil.isPending`).
  '/api/reisekosten/profil': {
    gliederung: null,
    funktion: '',
    wahlBeschlussVom: '',
    strasse: '',
    hausnr: '',
    plz: '',
    ort: '',
    telefon: '',
  },
  '/api/monitor/topic/mobilitaet': { topic: 'mobilitaet', articles: [MONITOR_ARTIKEL[0]] },
  '/api/monitor/polls': umfragenBayern,
  '/api/monitor/polls/overview': {
    entries: [{ parliament: 'bayern', gruene: 14.5, latestPollDate: '2026-12-01' }],
    fetchedAt: '2026-12-01T10:00:00.000Z',
  },
  '/api/monitor/polls/eu-greens': { results: [], fetchedAt: '2026-12-01T10:00:00.000Z' },
  // `/admin` (Überblick): ohne `live` stürzt die Statistik-Kachel an `.find`.
  '/api/auth/admin/statistics': {
    success: true,
    bucket: 'day',
    locale: 'all',
    from: '2026-11-10',
    to: '2026-12-09',
    generated_at: '2026-12-09T08:00:00.000Z',
    min_group_size: 5,
    suppressed_cells: 0,
    live: [],
    counter: { since: null, series: [] },
  },
  '/api/auth/admin/reports/stats': { open: 0 },
  '/api/auth/admin/support/stats': { unanswered: 0 },
  '/api/auth/admin/vorlagen/stats': {
    success: true,
    data: { pending: 0, published: 0, rejected: 0 },
  },
  '/api/auth/admin/landesverbaende': { success: true, data: [] },
  '/api/auth/admin/bgst/users': { success: true, data: [] },
  // `/voice-agent-test` wählt sein Notebook aus dieser Liste.
  '/api/voice/agent-session/notebooks': {
    notebooks: [{ id: 'berlin-notebook', name: 'Grüne Berlin' }],
  },
  '/api/auth/admin/landesverband/mine': {
    success: true,
    data: [{ id: 'berlin', name: 'Berlin', country: 'DE', assigned: false }],
  },
  '/api/auth/admin/landesverband/berlin': {
    success: true,
    data: { id: 'berlin', name: 'Berlin', country: 'DE', memberCount: 2 },
  },
  '/api/auth/admin/landesverband/berlin/users': {
    success: true,
    data: [
      {
        id: 'u1',
        displayName: 'Lena Hoffmann',
        email: 'lena@example.org',
        joinedAt: ZEITPUNKT,
        emailVerified: true,
      },
    ],
  },
  '/api/vorlagen/geteilt/pruef-vorlage': {
    success: true,
    data: {
      id: 'pruef-vorlage',
      title: 'Prüf-Vorlage',
      description: 'Eine geteilte Vorlage',
      preview_image_url: null,
      canvas_id: 'dddddddd-dddd-4ddd-8ddd-ddddddddddd1',
      share_mode: 'public',
      shared_by: 'Test User',
    },
  },
  '/api/auth/notebook-collections/pruef-notebook-abc123': eigenesNotebook,
  '/api/auth/notebook/collections/parteitage-system/overview': notebookUebersicht,
  '/api/documents/ffffffff-ffff-4fff-8fff-fffffffffff1/content': {
    success: true,
    data: {
      id: 'ffffffff-ffff-4fff-8fff-fffffffffff1',
      title: 'Prüf-Beschluss',
      filename: 'beschluss.pdf',
      page_count: 3,
      status: 'completed',
      vector_count: 12,
      source_type: 'upload',
      ocr_text: 'Wir beschließen den Ausbau des Nahverkehrs.',
      created_at: ZEITPUNKT,
    },
  },
  '/api/subtitler/share/pruef-token': {
    success: true,
    share: {
      title: 'Prüf-Reel',
      sharerName: 'Test User',
      status: 'ready',
      expiresAt: '2027-01-15T10:00:00.000Z',
      downloadCount: 0,
    },
  },
  '/api/chat-service/threads/shared/resolve/pruef-chat-abc123': geteilterChat,
  // Nacktes Array (`LoadedMessage[]`), gefragt mit `?threadId=`.
  '/api/chat-service/messages': [
    { id: 'm1', role: 'user', content: 'Was fordern wir zum Nahverkehr?' },
    { id: 'm2', role: 'assistant', content: 'Wir fordern mehr Geld für Bus und Bahn.' },
  ],
  '/api/video-ai/projects/pruef-schnitt-abc123': kiSchnittProjekt,
  '/api/video-ai/projects/pruef-reel-def123': kiSchnittFertig,
  '/api/parteitage/pruef-parteitag': parteitag,
  '/api/mail-inbox': {
    address: 'dev-pruef2@post.example.org',
    senders: [
      { id: 'a3a3a3a3-a3a3-4a3a-8a3a-a3a3a3a3a3a3', email: pruefMail.from, confirmed: true },
      {
        id: 'a4a4a4a4-a4a4-4a4a-8a4a-a4a4a4a4a4a4',
        email: 'buero@example.org',
        confirmed: false,
      },
    ],
  } satisfies MailInboxOverview,
  '/api/mail-inbox/messages': {
    messages: [
      pruefMail,
      {
        ...pruefMail,
        id: 'a5a5a5a5-a5a5-4a5a-8a5a-a5a5a5a5a5a5',
        slugSuffix: 'pruefn',
        status: 'rejected',
        rejectReason: 'sender_unconfirmed',
        from: 'neu@example.org',
        subject: null,
        attachmentCount: 0,
        spamSuspect: false,
        canConfirmSender: true,
      },
    ],
    nextBefore: null,
  } satisfies MailInboxMessages,
  '/api/mail-inbox/messages/pruefm': pruefMail,
  '/api/meetings': {
    meetings: [
      pruefMeeting,
      {
        ...pruefMeeting,
        id: 'x',
        status: 'analyzing',
        step: 'voices',
        recordingId: 'pruef-aufnahme',
      },
    ],
  },
  '/api/meetings/abcd23': pruefMeeting,
  '/api/calendar': pruefKalender,
  [`/api/calendar/projects/${PROJEKT_ID}`]: pruefKalender,
  '/api/calendar/calendars': { calendars: [] },
  '/api/early-access': {
    entries: [{ feature: 'sites', status: 'requested' }],
    offered: ['studio-ki-schnitt', 'sites', 'meetings', 'kalender', 'parteitage', 'terminumfragen'],
  },
  '/api/schedule-polls': {
    polls: [
      {
        id: '33333333-3333-4333-8333-333333333333',
        shareToken: PRUEF_UMFRAGE_TOKEN,
        title: pruefUmfrage.title,
        status: 'open',
        closesOn: null,
        isOwner: true,
        ownerName: 'Test User',
        answerCount: 1,
        optionCount: 2,
        firstDay: '2099-01-10',
        lastDay: '2099-01-12',
        chosen: null,
      },
    ],
  },
  [`/api/schedule-polls/shared/${PRUEF_UMFRAGE_TOKEN}`]: pruefUmfrage,
  [`/api/boards/public/${FIXTURE_BOARD_ID}`]: {
    share_mode: 'public',
    id: FIXTURE_BOARD_ID,
    title: 'Prüf-Board',
    content: { board_type: 'kanban' },
    share_permission: 'viewer',
    creator_name: 'Test User',
  },
  '/api/sites': eigeneSites,
  '/api/chatbots': { chatbots: [], limit: 10, publicOrigin: null },
  // Die Projektseite liest diese Listen als nackte Arrays bzw. eigene Hüllen;
  // die Auffangregel (ein Objekt) stürzte sie mit „o.map is not a function" ab.
  '/api/boards': [],
  '/api/docs': [],
  [`/api/auth/groups/${PROJEKT_ID}/instructions`]: { success: true, instructions: '' },
  [`/api/auth/groups/${PROJEKT_ID}/task-board`]: {
    success: true,
    board: null,
    tasks: [],
    openCount: 0,
    boards: [],
  },
  [`/api/auth/groups/${PROJEKT_ID}/cloud-sources`]: { success: true, sources: [] },
  '/api/memory': { memories: [] },
};

export async function installApiFixtures(page: Page): Promise<void> {
  await quietEditorChrome(page);

  // Auffangregel: leere, wohlgeformte Antwort statt eines Netzwerkfehlers.
  // `data` und `items` gleichzeitig, weil beide Hüllenformen im Bestand
  // vorkommen — eine Liste, die nichts enthält, rendert den Leerzustand.
  //
  // Als Prädikat, NICHT als Glob `**/api/**`: der Vite-Dev-Server liefert
  // Quelldateien unter ihrem echten Pfad aus, und
  // `/@fs/…/packages/shared/src/api/index.ts` enthält `/api/`. Der Glob hat
  // dieses Modul mit JSON beantwortet — React bootete gar nicht mehr, die
  // Seiten waren leer, und die Lane meldete 19× grün. Genau die Fehlerklasse,
  // gegen die diese Datei geschrieben ist.
  await page.route(
    (url) => url.pathname.startsWith('/api/'),
    (route) => json(route, { success: true, data: [], items: [] })
  );

  // Server-Sent-Events: eine JSON-Antwort bringt den EventSource dazu, in einer
  // Schleife neu zu verbinden („MIME type is not text/event-stream").
  await page.route(
    (url) => url.pathname.endsWith('/stream'),
    (route) => route.abort()
  );

  /**
   * Endpunkte, deren Antwortform die Auffangregel nicht trifft. Die Liste ist
   * empirisch: jeder Eintrag stand vorher als Fehlerzustand auf dem Bildschirm.
   *
   * Warum das überhaupt zählt: ein fehlgeschlagener Aufruf erzeugt einen
   * Hinweis, und die Hinweisfarben erreichen 3,07:1 (Warnung) bzw. 4,34:1
   * (Fehler). Die Lane hätte also elf Routen wegen eines Fehlers gerügt, den
   * sie selbst ausgelöst hat — ein Befund über das Prüfmittel, nicht über die
   * Oberfläche. (Dass die Hinweisfarben ihrerseits unter 4,5:1 liegen, ist ein
   * echter Befund; er gehört in einen eigenen PR, nicht in diese Liste.)
   *
   * Die vier letzten Einträge kamen dazu, als der Fehlergrenzen-Riegel in
   * `a11y.spec.ts` sichtbar machte, dass drei Routen gar nicht die Seite
   * zeigten, deren Namen sie trugen: die Auffangregel ist ein *Objekt*, und wer
   * das Ergebnis durchläuft, bekommt keinen Leerzustand, sondern einen Absturz
   * („object is not iterable", „filtered.map is not a function"). Deshalb ist
   * die Form hier jeweils die, die der Vertrag zusagt — Array bleibt Array.
   */
  const SONDERFORMEN: Record<string, unknown> = {
    // `apiClient.get<ApiThread[]>` — ein nacktes Array, keine Hülle.
    '/api/chat-service/threads': [],
    // ts-rest, `res.body.agents`.
    '/api/user-agents': { agents: [] },
    '/api/user-agents/public': { agents: [] },
    // `getProfile` liest `res.body.user`; ohne Eintrag zeigte „Konto" den Fehlerzustand.
    '/api/auth/profile': eigenesProfil,
    '/api/auth/profile/user-defaults': eigeneRollen,
    // The page of a project calendar finds its project in this list.
    '/api/auth/groups': {
      success: true,
      groups: [
        {
          id: PROJEKT_ID,
          name: 'Prüf-Projekt',
          role: 'admin',
          isAdmin: true,
          is_system: false,
          slug_suffix: 'abc123',
        },
      ],
    },
    '/api/auth/notebook-collections': { success: true, collections: [] },
    '/api/auth/notebook-collections/public': { success: true, collections: [] },
    '/api/auth/notebook-collections/likes': { success: true, liked_ids: [] },
    '/api/research/filters': { filters: {} },
    // ts-rest, `res.body.letterheads`. Der Briefkopf-Host hängt im
    // `GlobalChatProvider`, fragt also auf JEDER Route — ohne diese Zeile
    // schlägt der Fehlerhinweis-Guard nicht auf einer Seite an, sondern auf
    // allen.
    '/api/auth/letterheads': { letterheads: [] },
    // ts-rest `canvas.list`, `res.body` ist die Liste selbst — `/studio`.
    '/api/canvas': [],
    // ts-rest `groups.discoverPublicGroups`, ebenfalls nackt — `/projekte`.
    '/api/auth/groups/discover': [],
    // `/uebersetzer`. Ohne diese Zeile beantwortet die Auffangregel die
    // Sprachliste mit `{data: [], items: []}`, `sourceOptions` ruft
    // `languages.filter` auf `undefined` und die Seite zeigt den Fehlerhinweis
    // statt der Übersetzerfläche — geprüft würde dann eine Fehlermeldung.
    // Mindestens zwei Sprachen, sonst steht in der Schnellwahl nichts, dessen
    // Farben zu messen wären.
    '/api/translation/languages': {
      languages: [
        {
          code: 'de',
          name: 'Deutsch',
          usableAsSource: true,
          usableAsTarget: true,
          formality: true,
          glossary: true,
        },
        {
          code: 'en-GB',
          name: 'Englisch (britisch)',
          usableAsSource: false,
          usableAsTarget: true,
          formality: false,
          glossary: true,
        },
      ],
      glossaryPairs: ['de>en'],
      quota: {
        used: 2,
        limit: 10,
        remaining: 8,
        resetsAt: ZEITPUNKT,
        newsletterBonus: false,
      },
    },
    // `MediaListResponse`: die Liste heißt `data` (nicht `items`), und
    // `pagination` ist nicht optional — `getNextPageParam` liest es ohne Umweg,
    // `flatMap((page) => page.data)` ebenso. Mit `items` statt `data` ergibt der
    // flatMap `[undefined]`, und `/media-library` stirbt eine Zeile später an
    // `item.id`. Deshalb hier genau die Form aus `types.ts`.
    '/api/media': {
      success: true,
      data: [],
      pagination: { total: 0, limit: 24, offset: 0, hasMore: false },
    },
    // Saved notebooks on /wissen read `sections.some` through useMarketplaceKind.
    '/api/marketplace': emptyMarketplace,
    '/api/content/office': officeResponse,
    '/api/content/mediathek': mediathekResponse,
    '/api/trash': trashResponse,
    '/api/friends': friends,
    '/api/friends/assistenz/settings': friendGroala,
    '/api/friends/social/settings': friendSoli,
    '/api/friends/assistenz/latest': friendLatestGroala,
    '/api/friends/social/lv-posts': friendLvPosts,
    '/api/monitor/latest': monitorSnapshot,
    '/api/monitor/keyword-articles': keywordArticles,
    '/api/monitor/entities/gruene': entityGruene,
    '/api/monitor/what-happened': whatHappened,
    '/api/share/pruef-token': sharedMedia,
    '/api/podcasts/die-verkehrswende-abc123': podcast,
    '/api/explainables/pruef-erklaerung-abc123': explainable,
    [`/api/explainables/shared/${FIXTURE_EXPLAINABLE_TOKEN}`]: explainable,
    // `marketplaceFrontpageResponseSchema`: `shelves` is read with `.find`, so the
    // catch-all object would crash „Start" into the error boundary.
    '/api/marketplace/frontpage': { featured: null, featureId: null, shelves: [], collections: [] },
    // Einstellungen „Wolke": `sites.length` bzw. `polls.length` auf der
    // Auffangregel stürzte den Bereich in die Fehlergrenze.
    '/api/auth/antragsgruen-sites': {
      enabled: false,
      botAccount: null,
      limit: 0,
      sites: [],
    } satisfies AntragsgruenSiteListResponse,
    '/api/auth/nuudel-polls': {
      enabled: false,
      limitPerDay: 0,
      polls: [],
    } satisfies NuudelPollListResponse,
    // Einstellungen „Nutzung": `totals.requests` ohne Umweg.
    '/api/usage/me': {
      success: true,
      days: 30,
      since: ZEITPUNKT,
      totals: {
        requests: 40,
        input_tokens: 120_000,
        output_tokens: 30_000,
        total_tokens: 150_000,
        images: 2,
        transcriptions: 1,
        searches: 6,
        speech_seconds: 0,
      },
      footprint: {
        energy_wh: 12.5,
        emissions_g: 4.1,
        measured_share: 0.6,
        bounded_share: 0.2,
        covered_share: 1,
        image_energy_wh: 1.2,
        image_emissions_g: 0.4,
        reference_energy_wh: 30,
        reference_emissions_g: 10,
        market_emissions_g: 1.2,
        image_market_emissions_g: 0.1,
        market_backed_share: 0.5,
      },
      daily: [],
      byFeature: [],
      byModel: [],
    } satisfies GetUserUsageResponseDto,
    // Einstellungen „Nutzung": liest `works.chats` ohne Umweg.
    '/api/usage/me/activity': {
      success: true,
      member_since: ZEITPUNKT,
      works: {
        chats: 12,
        user_messages: 48,
        assistant_words: 9_300,
        documents: 4,
        designs: 3,
        ai_images: 2,
        subtitled_videos: 1,
        deep_research: 0,
      },
      documents_by_type: [],
      heatmap: [{ day: '2026-01-15', count: 3 }],
    } satisfies GetUserActivityResponseDto,
    ...PARAMETER_ROUTEN,
  };
  // Bilder zuletzt registriert, damit sie vor den JSON-Regeln gewinnen.
  for (const [pfad, antwort] of Object.entries(SONDERFORMEN)) {
    await page.route(
      (url) => url.pathname === pfad,
      (route) => json(route, antwort)
    );
  }

  // Kommentare und Reaktionen unter Agent- und Rezeptseiten (`/api/comments/<art>/<id>`).
  await page.route(
    (url) => url.pathname.startsWith('/api/comments/'),
    (route) => json(route, { success: true, reactions: [], comments: [] })
  );

  await page.route(
    (url) => url.pathname === '/api/wrapped',
    (route) => json(route, WRAPPED_INDEX)
  );
  await page.route(
    (url) => url.pathname === '/api/wrapped/me',
    (route) => json(route, WRAPPED_ME)
  );
  await page.route(
    (url) => url.pathname === '/api/wrapped/lv/berlin',
    (route) => json(route, WRAPPED_LV)
  );

  for (const dokument of OFFICE_EDITOREN) {
    await page.route(
      (url) => url.pathname === `/api/docs/resolve/${dokument.id}`,
      (route) => json(route, dokument)
    );
  }

  await page.route(
    (url) => url.pathname === `/api/pdf-documents/${PDF_FIXTURE_ID}`,
    (route) => json(route, { title: 'Prüf-PDF', sources: [], canWrite: true })
  );
  await page.route(
    (url) => url.pathname === `/api/boards/${FIXTURE_BOARD_ID}`,
    (route) => json(route, boardDocument)
  );
  await page.route(
    (url) => url.pathname === `/api/boards/${FIXTURE_BOARD_ID}/state`,
    (route) => json(route, boardState)
  );

  await page.route(
    (url) =>
      (/\/(images\/\d+|preview)$/.test(url.pathname) && /explainables|share/.test(url.pathname)) ||
      url.pathname.startsWith('/api/parteitage/media/'),
    (route) => route.fulfill({ status: 200, contentType: 'image/png', body: PNG_1X1 })
  );
}
