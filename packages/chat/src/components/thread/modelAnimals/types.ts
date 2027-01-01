import { type ModelAnimal, type ModelAnimalId } from '../../../lib/modelAnimals';
import { type ReasoningLevel } from '../../../lib/reasoningLevels';

/** Was Menü (Desktop) und Blatt (Handy) der Modellauswahl gemeinsam brauchen. */
export interface AnimalPickerProps {
  choices: readonly ModelAnimal[];
  current: ModelAnimal;
  onPick: (animal: ModelAnimal) => void;
  /** Fehlt, solange die Einstellungen nicht geladen sind; `level: null` = denkt nie. */
  reasoning: {
    level: ReasoningLevel | null;
    levels: readonly ReasoningLevel[];
    onChange: (level: ReasoningLevel) => void;
  } | null;
}

/** Die Geste eines Tiers: 850 ms, danach wieder Ruhe. */
export const PLAY_MS = 850;

export type PlayingAnimal = ModelAnimalId | null;
