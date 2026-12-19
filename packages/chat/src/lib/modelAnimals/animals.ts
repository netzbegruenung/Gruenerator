import { AUTO_MODEL_ID, type SelectedModel } from '../resolveAutoModel';

import { type ANIMAL_SVG_INNER } from './animalSvgs';

/**
 * Die Stufen der Modellauswahl mit Tieren, für Web und App. Jedes Tier ist eine
 * Lane (`modelId`, geschrieben nach `selectedModel`):
 *
 * - Supergrün: `gruenerator-small`, Gemma 4 über Melious `:eco`.
 * - Ausgewogen: die Auto-Policy, die auf Gemma 4 antwortet. Bleibt damit die
 *   Voreinstellung wie vorher „Automatisch".
 * - Speed: Mistral 5 Nano. Ultra: Mistral 5 Flash.
 *
 * Panda hat kein Tierbild und erscheint nur, wenn die Person Panda
 * freigeschaltet hat. Ebenso „Test": die Testroute für neue Modelle, die der
 * Server nur Instanz-Admins und dem Dev-Bypass einschaltet.
 */
export const MODEL_ANIMALS = [
  {
    id: 'frosch',
    modelId: 'gruenerator-small',
    name: 'Supergrün',
    paw: '#62b03c',
    figure: 'frosch',
  },
  {
    id: 'fuchs',
    modelId: AUTO_MODEL_ID,
    name: 'Ausgewogen',
    paw: '#8a4a24',
    figure: 'fuchs',
  },
  {
    id: 'hase',
    modelId: 'gruenerator-speed',
    name: 'Speed',
    paw: '#c39a62',
    figure: 'hase',
  },
  {
    id: 'wisent',
    modelId: 'gruenerator-ultra',
    name: 'Ultra',
    paw: '#7c4b2a',
    figure: 'wisent',
  },
  {
    id: 'panda',
    modelId: 'gruenerator-panda',
    name: 'Panda',
    paw: null,
    figure: null,
  },
  {
    id: 'test',
    modelId: 'gruenerator-test',
    name: 'Test',
    paw: null,
    figure: null,
  },
] as const satisfies readonly {
  id: string;
  modelId: SelectedModel;
  name: string;
  paw: string | null;
  figure: keyof typeof ANIMAL_SVG_INNER | null;
}[];

export type ModelAnimal = (typeof MODEL_ANIMALS)[number];
export type ModelAnimalId = ModelAnimal['id'];
export type ModelAnimalFigure = keyof typeof ANIMAL_SVG_INNER;

/**
 * Die Tiere, die eine Person sieht: Ausgewogen immer, jedes andere nur, wenn
 * seine Lane unter den sichtbaren Modellen (`visibleComposerModels`) steht —
 * so verschwindet Panda ohne Freischaltung und jede abgeschaltete Lane.
 */
export function visibleModelAnimals(visibleModelIds: ReadonlySet<string>): readonly ModelAnimal[] {
  return MODEL_ANIMALS.filter((a) => a.modelId === AUTO_MODEL_ID || visibleModelIds.has(a.modelId));
}

/**
 * Das Tier zu einer gespeicherten Wahl. Eine Lane ohne eigenes Tier (etwa ein
 * früher gewähltes `gruenerator-medium`) zeigt Ausgewogen.
 */
export function animalForModel(
  choices: readonly ModelAnimal[],
  selectedModel: SelectedModel | null | undefined
): ModelAnimal {
  return (
    choices.find((a) => a.modelId === (selectedModel ?? AUTO_MODEL_ID)) ??
    choices.find((a) => a.modelId === AUTO_MODEL_ID) ??
    MODEL_ANIMALS[1]
  );
}
