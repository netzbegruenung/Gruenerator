// Single source for the links in the docs' footer. Every link here ends up in a
// rendered page, so `onBrokenLinks: 'throw'` turns a stale entry into a build
// failure. The page navigation itself lives in sidebars.ts.
// Node-safe on purpose (imported by docusaurus.config.ts): data only.

// The footer's "Bereiche" column.
export const SECTIONS = [
  { id: 'guides', label: 'Guides', intro: '/docs/guides' },
  { id: 'sonstiges', label: 'Sonstiges', intro: '/docs/sonstiges/einstellungen' },
] as const;

// The footer's "Verstehen" column.
export const ABOUT_LINKS: { label: string; to: string }[] = [
  { label: 'Nachhaltigkeit', to: '/docs/basics/nachhaltigkeit' },
  { label: 'Barrierefreiheit', to: '/docs/basics/barrierefreiheit' },
];

// The footer's "Mehr" column.
export const EXTRA_LINKS = {
  webinare: { label: 'Webinare', to: '/docs/webinare' },
  archiv: { label: 'Archiv', to: '/docs/category/archiv' },
  bildnachweise: { label: 'Bildnachweise', to: '/docs/bildnachweise' },
} as const;
