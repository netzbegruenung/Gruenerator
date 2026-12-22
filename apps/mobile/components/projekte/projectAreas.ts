/** Die Bereiche eines Projekts mit eigener Seite: `/projekte/<id>/<bereich>`. */
export const PROJECT_AREA_TITLES = {
  austausch: 'Austausch',
  aktivitaet: 'Aktivität',
  anweisungen: 'Anweisungen',
  kontext: 'Kontext',
  rezepte: 'Rezepte',
  gedaechtnis: 'Gedächtnis',
  chats: 'Chats',
  wiederkehrend: 'Wiederkehrend',
  links: 'Links',
  cloud: 'Cloud',
  mitglieder: 'Mitglieder',
} as const;

export type ProjectArea = keyof typeof PROJECT_AREA_TITLES;

export const isProjectArea = (value: string | undefined): value is ProjectArea =>
  value !== undefined && Object.hasOwn(PROJECT_AREA_TITLES, value);
