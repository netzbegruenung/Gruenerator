import { type ANIMAL_SVG_INNER } from './animalSvgs';

/**
 * Die Stufen der Modellauswahl mit Tieren, für Web und App. Rein clientseitiger
 * Prototyp: die Wahl landet im Mock-Store und ändert das gesendete Modell (noch)
 * nicht. Panda hat kein Tierbild und erscheint nur, wenn die Person Panda
 * freigeschaltet hat.
 */
export const MODEL_ANIMALS = [
  { id: 'frosch', name: 'Supergrün', hint: 'Spart Strom', paw: '#62b03c', figure: 'frosch' },
  { id: 'fuchs', name: 'Ausgewogen', hint: 'Passt sich an', paw: '#8a4a24', figure: 'fuchs' },
  { id: 'hase', name: 'Speed', hint: 'Antwortet sofort', paw: '#c39a62', figure: 'hase' },
  { id: 'wisent', name: 'Ultra', hint: 'Denkt gründlich', paw: '#7c4b2a', figure: 'wisent' },
  { id: 'panda', name: 'Panda', hint: 'Für sehr anspruchsvolle Aufgaben', paw: null, figure: null },
] as const satisfies readonly {
  id: string;
  name: string;
  hint: string;
  paw: string | null;
  figure: keyof typeof ANIMAL_SVG_INNER | null;
}[];

export type ModelAnimal = (typeof MODEL_ANIMALS)[number];
export type ModelAnimalId = ModelAnimal['id'];
export type ModelAnimalFigure = keyof typeof ANIMAL_SVG_INNER;

/**
 * Die Tiere, die eine Person sieht: Panda nur, wenn die sichtbaren Modelle
 * (`visibleComposerModels`) die Panda-Lane enthalten.
 */
export function visibleModelAnimals(pandaVisible: boolean): readonly ModelAnimal[] {
  return MODEL_ANIMALS.filter((a) => a.id !== 'panda' || pandaVisible);
}
