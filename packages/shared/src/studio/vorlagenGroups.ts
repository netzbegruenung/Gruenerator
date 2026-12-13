import { type SharepicFormId } from '@gruenerator/contracts';

/**
 * The sharepic forms as people look for them: forms that answer the same need
 * share one entry. The catalogue's form filter (`/vorlagen?form=<id>`) and the
 * Studio's „Vorlagen durchsuchen" both read this list. An id is the group's
 * first form, so a link to a single form still lands in its group.
 */
export const VORLAGEN_GROUPS = [
  {
    id: 'einzelbild',
    label: 'Einzelbild & Schlagzeile',
    forms: ['einzelbild', 'schlagzeile', 'bingo'],
  },
  { id: 'zitat', label: 'Menschen & Zitate', forms: ['zitat', 'interview', 'vorstellung'] },
  { id: 'karussell', label: 'Karussell', forms: ['karussell'] },
  { id: 'zahl', label: 'Zahlen & Diagramme', forms: ['zahl', 'diagramm', 'rechnung'] },
  {
    id: 'infografik',
    label: 'Fakten & Infografik',
    forms: ['infografik', 'faktenbild', 'faktencheck', 'vergleich'],
  },
  { id: 'termine', label: 'Termine & Veranstaltung', forms: ['termine', 'veranstaltung'] },
] as const satisfies readonly { id: SharepicFormId; label: string; forms: SharepicFormId[] }[];

export type VorlagenGroup = (typeof VORLAGEN_GROUPS)[number];

const formsOf = (group: VorlagenGroup): readonly SharepicFormId[] => group.forms;

export const groupHasForm = (group: VorlagenGroup, form: SharepicFormId): boolean =>
  formsOf(group).includes(form);

/** The group a `?form=` value names: its id, or any form inside it. */
export const findVorlagenGroup = (value: string | null): VorlagenGroup | null =>
  VORLAGEN_GROUPS.find(
    (group) => group.id === value || formsOf(group).some((form) => form === value)
  ) ?? null;
