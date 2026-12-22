import { type ReasoningPreference } from '@gruenerator/contracts';
import {
  hasTierVariants,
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
 * gespeichert wird; `level` ist `null`, wenn das Modell nie nachdenkt.
 */
export function reasoningForModel(
  modelId: string,
  saved: SavedModelSettings
): { key: string; level: ReasoningLevel | null } {
  const lane = hasTierVariants(modelId)
    ? tierVariantLaneId(modelId, saved.tierModels[modelId])
    : modelId;
  const key = reasoningKeyOf(lane);
  if (laneNeverThinks(lane)) return { key, level: null };
  const stored = saved.reasoning[key];
  return { key, level: REASONING_LEVELS.find((l) => l.value === stored) ?? REASONING_LEVELS[1] };
}
