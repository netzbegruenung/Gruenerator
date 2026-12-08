// Single source for the docs' presentation layer: the startpage lists,
// the navbar and the footer are all built from this file. Every link here
// ends up in a rendered page, so `onBrokenLinks: 'throw'` turns a stale
// entry into a build failure — keep ids matching the docs/ folder names
// and sidebarIds matching sidebars.ts.
// Node-safe on purpose (imported by docusaurus.config.ts): data only.

export type DocSection = {
  /** Matches the folder name under docs/. */
  id: string;
  label: string;
  description: string;
  /** The page a startpage entry and the category redirect land on. */
  intro: string;
  /** Matches a key in sidebars.ts. */
  sidebarId: string;
  /** Main navbar entry, or nested below the Features entry. */
  navbar: 'direct' | 'features';
  /**
   * Position among the 'direct' navbar entries, lowest first. Entries without
   * one keep their array order behind those that have one.
   *
   * Separate from the array order on purpose: this list also drives the
   * startpage and the footer, where the reading order is a different
   * question from what belongs leftmost in the header.
   */
  navbarOrder?: number;
  /**
   * Shortcuts into the section, listed under its name in the startpage
   * directory. Two more readers take only one section's list: the Features
   * navbar dropdown (Features) and the footer's "Verstehen" column (Basics).
   * Labels match the pages' sidebar_label where one exists.
   */
  topPages?: { label: string; to: string }[];
};

export const SECTIONS: DocSection[] = [
  {
    id: 'basics',
    label: 'Basics',
    description:
      'Was der Grünerator ist, welche Werkzeuge es gibt, worauf er aufbaut — und wie Sprachmodelle funktionieren und wo ihre Grenzen liegen.',
    intro: '/docs/basics/intro',
    sidebarId: 'basicsSidebar',
    navbar: 'direct',
    navbarOrder: 1,
    topPages: [
      { label: 'Einführung', to: '/docs/basics/intro' },
      { label: 'Nachhaltigkeit', to: '/docs/basics/nachhaltigkeit' },
      { label: 'Deine Daten', to: '/docs/basics/notebook' },
      { label: 'Barrierefreiheit', to: '/docs/basics/barrierefreiheit' },
      { label: 'Sprachmodelle', to: '/docs/basics/wie-llms-funktionieren' },
      { label: 'Risiken', to: '/docs/basics/risiken-und-gefahren-von-llms' },
      { label: 'Kennzeichnung', to: '/docs/basics/Kennzeichnungs-Guide' },
    ],
  },
  {
    id: 'guides',
    label: 'Guides',
    description:
      'Kurze Schritt-für-Schritt-Anleitungen für einzelne Aufgaben — sortiert nach dem, was du erledigen willst.',
    intro: '/docs/guides/intro',
    sidebarId: 'guidesSidebar',
    navbar: 'direct',
    navbarOrder: 2,
    topPages: [
      { label: 'Sharepic erstellen', to: '/docs/guides/bilder-videos/sharepic-erstellen' },
      {
        label: 'Social-Media-Beitrag schreiben',
        to: '/docs/guides/texte-dokumente/social-media-beitrag',
      },
      { label: 'Antrag für den Gemeinderat', to: '/docs/guides/texte-dokumente/antrag-stadtrat' },
      { label: 'Video untertiteln', to: '/docs/guides/bilder-videos/video-untertiteln' },
      { label: 'Projekt erstellen', to: '/docs/guides/wissen-projekte/projekt-erstellen' },
      { label: 'Grüne Wolke einbinden', to: '/docs/guides/verbinden/gruene-wolke-einbinden' },
    ],
  },
  {
    id: 'chat',
    label: 'Chat',
    description:
      'Im Gespräch arbeiten: fragen, recherchieren, Dateien mitgeben, Inhalte erstellen.',
    intro: '/docs/chat/ki-chat',
    sidebarId: 'chatSidebar',
    navbar: 'features',
    topPages: [
      { label: 'Der KI-Chat', to: '/docs/chat/ki-chat' },
      { label: 'Was kann ich fragen?', to: '/docs/chat/was-kann-ich-fragen' },
      { label: 'Dateien hinzufügen', to: '/docs/chat/dateien-hinzufuegen' },
      { label: 'KI-Modelle', to: '/docs/chat/ki-modelle' },
      { label: 'Im Projekt chatten', to: '/docs/chat/im-projekt-chatten' },
    ],
  },
  {
    id: 'features',
    label: 'Features',
    description:
      'Office, der Marktplatz und die Inhalte der Landesverbände — was der Grünerator neben dem Chat kann.',
    intro: '/docs/features/intro',
    sidebarId: 'featuresSidebar',
    navbar: 'direct',
    topPages: [
      { label: 'Office', to: '/docs/features/office' },
      { label: 'Sharepics', to: '/docs/features/sharepics' },
      { label: 'Marktplatz', to: '/docs/features/marktplatz' },
      { label: 'Notebooks', to: '/docs/features/notebooks' },
      { label: 'Landesverband-Rezepte', to: '/docs/features/landesverbaende' },
    ],
  },
  {
    id: 'sonstiges',
    label: 'Sonstiges',
    description: 'Was in keinen der anderen Bereiche gehört.',
    intro: '/docs/sonstiges/inhaltsdatenbank',
    sidebarId: 'sonstigesSidebar',
    navbar: 'direct',
    topPages: [
      { label: 'Einstellungen', to: '/docs/sonstiges/einstellungen' },
      { label: 'Inhaltsdatenbank', to: '/docs/sonstiges/inhaltsdatenbank' },
      { label: 'Wie diese Doku entsteht', to: '/docs/sonstiges/wie-diese-doku-entsteht' },
    ],
  },
];

export type QuickTask = { label: string; description: string; to: string };

export const QUICK_TASKS: QuickTask[] = [
  {
    label: 'Fragen stellen & Texte schreiben',
    description: 'Anträge, Reden und Pressemitteilungen direkt im Chat entwerfen.',
    to: '/docs/chat/was-kann-ich-fragen',
  },
  {
    label: 'Gemeinsam an einem Dokument arbeiten',
    description: 'Texte in Echtzeit zu mehreren schreiben, teilen und versionieren.',
    to: '/docs/features/dokumente',
  },
  {
    label: 'Eine Präsentation bauen',
    description: 'Folien anlegen, gestalten und als PDF oder PPTX exportieren.',
    to: '/docs/features/praesentationen',
  },
  {
    label: 'Für deinen Landesverband einrichten',
    description: 'Einmal die Rolle hinterlegen — danach kennt der Grünerator euren Stil.',
    to: '/docs/guides/einrichten/landesverband-einrichten',
  },
  {
    label: 'Eigenes Wissen anlegen',
    description: 'Ein Notebook mit euren Dokumenten und Webseiten füttern.',
    to: '/docs/guides/wissen-projekte/eigenes-notebook-erstellen',
  },
  {
    label: 'Mit anderen Tools verbinden',
    description: 'Konnektoren einrichten — vom Kalender bis zur Grünen Wolke.',
    to: '/docs/guides/verbinden/konnektoren-einrichten',
  },
];

// The chips under the startpage search: what people look for most.
export const SEARCH_SHORTCUTS: { label: string; to: string }[] = [
  { label: 'Sharepic erstellen', to: '/docs/guides/bilder-videos/sharepic-erstellen' },
  { label: 'Notebook anlegen', to: '/docs/guides/wissen-projekte/eigenes-notebook-erstellen' },
  { label: 'Antrag schreiben', to: '/docs/guides/texte-dokumente/antrag-stadtrat' },
  { label: 'Landesverband', to: '/docs/guides/einrichten/landesverband-einrichten' },
  { label: 'KI-Modelle', to: '/docs/chat/ki-modelle' },
  { label: 'Deine Daten', to: '/docs/basics/notebook' },
];

// Small utilities that don't fit the section grid.
export const EXTRA_LINKS = {
  webinare: { label: 'Webinare', to: '/docs/webinare' },
  archiv: { label: 'Archiv', to: '/docs/category/archiv' },
  bildnachweise: { label: 'Bildnachweise', to: '/docs/bildnachweise' },
} as const;
