import { create } from 'zustand';

import { type ModelAnimalId } from '../components/thread/modelAnimals/animals';

interface AnimalModelMockState {
  selected: ModelAnimalId;
  setSelected: (id: ModelAnimalId) => void;
}

/**
 * Prototyp-Zustand der Tier-Modellauswahl. Bewusst ohne persist und ohne
 * Verbindung zu `selectedModel`: das Backend für die Tier-Stufen gibt es noch nicht.
 */
export const useAnimalModelMockStore = create<AnimalModelMockState>()((set) => ({
  selected: 'fuchs',
  setSelected: (selected) => set({ selected }),
}));
