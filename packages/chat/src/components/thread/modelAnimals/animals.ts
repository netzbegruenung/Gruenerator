import { type ComponentType } from 'react';

import { Frosch, Fuchs, Hase, Wisent } from './figures';

/**
 * Die Stufen der Modellauswahl mit Tieren. Rein clientseitiger Prototyp: die
 * Wahl landet im Mock-Store und ändert das gesendete Modell (noch) nicht.
 * Panda hat kein Tierbild und erscheint nur, wenn die Person Panda freigeschaltet hat.
 */
export const MODEL_ANIMALS = [
  { id: 'frosch', name: 'Supergrün', hint: 'Spart Strom', paw: '#62b03c', Figure: Frosch },
  { id: 'fuchs', name: 'Ausgewogen', hint: 'Passt sich an', paw: '#8a4a24', Figure: Fuchs },
  { id: 'hase', name: 'Speed', hint: 'Antwortet sofort', paw: '#c39a62', Figure: Hase },
  { id: 'wisent', name: 'Ultra', hint: 'Denkt gründlich', paw: '#7c4b2a', Figure: Wisent },
  { id: 'panda', name: 'Panda', hint: 'Für sehr anspruchsvolle Aufgaben', paw: null, Figure: null },
] as const satisfies readonly {
  id: string;
  name: string;
  hint: string;
  paw: string | null;
  Figure: ComponentType<{ size: number }> | null;
}[];

export type ModelAnimal = (typeof MODEL_ANIMALS)[number];
export type ModelAnimalId = ModelAnimal['id'];
