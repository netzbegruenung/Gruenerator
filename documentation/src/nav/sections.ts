// Single source for the docs' presentation layer: the startpage lists
// and the footer are built from this file. Every link here
// ends up in a rendered page, so `onBrokenLinks: 'throw'` turns a stale
// entry into a build failure — keep ids matching the docs/ folder names.
// The page navigation itself lives in sidebars.ts.
// Node-safe on purpose (imported by docusaurus.config.ts): data only.

export type DocSection = {
  /** Matches the folder name under docs/. */
  id: string;
  label: string;
  description: string;
  /** The page a startpage entry and the category redirect land on. */
  intro: string;
  /**
   * Shortcuts into the section, listed under its name in the startpage
   * directory. Labels match the pages' sidebar_label where one exists.
   */
  topPages?: { label: string; to: string }[];
};

export const SECTIONS: DocSection[] = [
  {
    id: 'guides',
    label: 'Guides',
    description:
      'Kurze Schritt-für-Schritt-Anleitungen für einzelne Aufgaben — sortiert nach dem, was du erledigen willst.',
    intro: '/docs/guides',
    topPages: [
      { label: 'Einführung', to: '/docs/basics/intro' },
      { label: 'Sharepic erstellen', to: '/docs/guides/bilder-videos/sharepic-erstellen' },
      {
        label: 'Texte im Chat schreiben',
        to: '/docs/guides/chat/texte-im-chat-schreiben',
      },
      { label: 'Video untertiteln', to: '/docs/guides/bilder-videos/video-untertiteln' },
      { label: 'Projekt erstellen', to: '/docs/guides/projekte/projekt-erstellen' },
      { label: 'Grüne Wolke einbinden', to: '/docs/guides/verbinden/gruene-wolke-einbinden' },
    ],
  },
  {
    id: 'sonstiges',
    label: 'Sonstiges',
    description: 'Konto, Daten, Kennzeichnung und Webinare.',
    intro: '/docs/sonstiges/einstellungen',
    topPages: [
      { label: 'Einstellungen', to: '/docs/sonstiges/einstellungen' },
      { label: 'Deine Daten', to: '/docs/sonstiges/notebook' },
      { label: 'Kennzeichnung', to: '/docs/sonstiges/Kennzeichnungs-Guide' },
      { label: 'Webinare', to: '/docs/webinare' },
      { label: 'Wie diese Doku entsteht', to: '/docs/sonstiges/wie-diese-doku-entsteht' },
    ],
  },
];

// The footer's "Verstehen" column.
export const ABOUT_LINKS: { label: string; to: string }[] = [
  { label: 'Einführung', to: '/docs/basics/intro' },
  { label: 'Nachhaltigkeit', to: '/docs/basics/nachhaltigkeit' },
  { label: 'Barrierefreiheit', to: '/docs/basics/barrierefreiheit' },
];

export type QuickTask = { label: string; description: string; to: string };

export const QUICK_TASKS: QuickTask[] = [
  {
    label: 'Texte im Chat schreiben',
    description: 'Anträge, Reden und Pressemitteilungen direkt im Chat entwerfen.',
    to: '/docs/guides/chat/texte-im-chat-schreiben',
  },
  {
    label: 'Gemeinsam an einem Dokument arbeiten',
    description: 'Texte in Echtzeit zu mehreren schreiben, teilen und versionieren.',
    to: '/docs/guides/texte-dokumente/dokument-bearbeiten',
  },
  {
    label: 'Eine Präsentation bauen',
    description: 'Folien anlegen, gestalten und als PDF oder PPTX exportieren.',
    to: '/docs/guides/texte-dokumente/praesentation-erstellen',
  },
  {
    label: 'Für deinen Landesverband einrichten',
    description: 'Einmal die Rolle hinterlegen — danach kennt der Grünerator euren Stil.',
    to: '/docs/guides/einrichten/landesverband-einrichten',
  },
  {
    label: 'Eigenes Wissen anlegen',
    description: 'Ein Notebook mit euren Dokumenten und Webseiten füttern.',
    to: '/docs/guides/notebooks/eigenes-notebook-erstellen',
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
  { label: 'Notebook anlegen', to: '/docs/guides/notebooks/eigenes-notebook-erstellen' },
  {
    label: 'Antrag schreiben',
    to: '/docs/guides/chat/texte-im-chat-schreiben#antrag-für-den-gemeinderat-schreiben',
  },
  { label: 'Landesverband', to: '/docs/guides/einrichten/landesverband-einrichten' },
  { label: 'KI-Modelle', to: '/docs/basics/gruenerator-pro-eu' },
  { label: 'Deine Daten', to: '/docs/sonstiges/notebook' },
];

// Small utilities that don't fit the section grid.
export const EXTRA_LINKS = {
  webinare: { label: 'Webinare', to: '/docs/webinare' },
  archiv: { label: 'Archiv', to: '/docs/category/archiv' },
  bildnachweise: { label: 'Bildnachweise', to: '/docs/bildnachweise' },
} as const;
