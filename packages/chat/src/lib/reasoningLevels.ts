import { type ReasoningPreference } from '@gruenerator/contracts';
import {
  hasTierVariants,
  laneHasMaxReasoning,
  laneNeverThinks,
  reasoningKeyOf,
  tierVariantLaneId,
} from '@gruenerator/shared/models';

/**
 * „Nachdenken“ im Modellwähler (Web, App) und unter Einstellungen → KI-Modelle.
 * Die Drahtwerte sind F0 (`reasoningPreferenceSchema`), die Beschriftung nicht:
 * „Kurz“ statt „Schnell“, damit es nicht mit dem Modell „Speed“ verwechselt wird.
 */
export const REASONING_LEVELS = [
  { value: 'off', label: 'Kurz', description: 'Antwortet möglichst direkt', recommended: false },
  {
    value: 'auto',
    label: 'Automatisch',
    description: 'Denkt nach, wenn die Frage es braucht',
    recommended: true,
  },
  {
    value: 'on',
    label: 'Gründlich',
    description: 'Denkt bei jeder Nachricht nach',
    recommended: false,
  },
  {
    value: 'max',
    label: 'Maximal',
    description: 'Denkt am längsten nach, dauert deutlich länger',
    recommended: false,
  },
] as const satisfies readonly {
  value: ReasoningPreference;
  label: string;
  description: string;
  recommended: boolean;
}[];

export type ReasoningLevel = (typeof REASONING_LEVELS)[number];

/** `user_defaults.chat.reasoning` und `.tierModels`, wie sie im Profil stehen. */
export interface SavedModelSettings {
  reasoning: Partial<Record<string, ReasoningPreference>>;
  tierModels: Partial<Record<string, string>>;
}

/**
 * Die Stufe eines Modells im Wähler. `key` ist der Schlüssel, unter dem sie
 * gespeichert wird; `level` ist `null`, wenn das Modell nie nachdenkt. `levels`
 * sind die wählbaren Stufen: „Maximal“ nur, wo es mehr ist als „Gründlich“.
 */
export function reasoningForModel(
  modelId: string,
  saved: SavedModelSettings
): { key: string; level: ReasoningLevel | null; levels: readonly ReasoningLevel[] } {
  const lane = hasTierVariants(modelId)
    ? tierVariantLaneId(modelId, saved.tierModels[modelId])
    : modelId;
  const key = reasoningKeyOf(lane);
  if (laneNeverThinks(lane)) return { key, level: null, levels: [] };
  const levels = REASONING_LEVELS.filter((l) => l.value !== 'max' || laneHasMaxReasoning(lane));
  const stored = saved.reasoning[key];
  return { key, level: levels.find((l) => l.value === stored) ?? REASONING_LEVELS[1], levels };
}
