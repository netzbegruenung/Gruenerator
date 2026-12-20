/**
 * Welches Modell eine Stufe des Modellwählers für diese Person fährt
 * (Einstellungen → KI-Modelle, gespeichert unter
 * `profiles.user_defaults.chat.tierModels`). Die eine Stelle, die aus der
 * gewählten Stufe die Lane macht — für den Chat und das Notebook.
 */
import { type ReasoningPreference, reasoningPreferenceSchema } from '@gruenerator/contracts';
import { TIER_VARIANTS, hasTierVariants, tierVariantLaneId } from '@gruenerator/core/models';

import { createLogger } from '../../utils/logger.js';

import { getProfileService } from './ProfileService.js';

const log = createLogger('tierModelChoice');

export async function applyTierModelChoice<T extends string | null | undefined>(
  modelId: T,
  userId: string | null | undefined
): Promise<T | string> {
  if (!modelId || !userId || !hasTierVariants(modelId)) return modelId;
  try {
    const profile = await getProfileService().getProfileById(userId);
    const chat = profile?.user_defaults?.chat as Record<string, unknown> | undefined;
    const choices = chat?.tierModels as Record<string, unknown> | undefined;
    return tierVariantLaneId(modelId, choices?.[modelId]);
  } catch (err) {
    // Die Wahl ist Komfort: ohne Profil antwortet die Voreinstellung der Stufe.
    log.warn(`Modellwahl der Stufe ${modelId} nicht lesbar, nehme die Voreinstellung:`, err);
    return modelId;
  }
}

/**
 * Unter welchem Schlüssel die Nachdenk-Einstellung eines Modells steht:
 * `<stufe>:<variante>`, auch für die Voreinstellung der Stufe (die als bloße
 * Stufe läuft, siehe `tierVariantLaneId`); `auto` ist Ausgewogen; eine Stufe
 * ohne Varianten (Panda, Test) heißt wie sie selbst.
 */
export function reasoningKeyOf(laneId: string | null | undefined): string {
  const lane = !laneId || laneId === 'auto' ? 'gruenerator-medium' : laneId;
  return hasTierVariants(lane) ? `${lane}:${TIER_VARIANTS[lane][0]!.id}` : lane;
}

/**
 * Ob diese Person das Modell `laneId` nachdenken lässt
 * (`user_defaults.chat.reasoning[<schlüssel>]`). Fehlt der Wert, ist er
 * unbekannt oder ist das Profil nicht lesbar: `auto`.
 */
export async function reasoningPreferenceOf(
  userId: string | null | undefined,
  laneId: string | null | undefined
): Promise<ReasoningPreference> {
  if (!userId) return 'auto';
  try {
    const profile = await getProfileService().getProfileById(userId);
    const chat = profile?.user_defaults?.chat as Record<string, unknown> | undefined;
    const byModel = chat?.reasoning;
    if (byModel == null || typeof byModel !== 'object') return 'auto';
    const parsed = reasoningPreferenceSchema.safeParse(
      (byModel as Record<string, unknown>)[reasoningKeyOf(laneId)]
    );
    return parsed.success ? parsed.data : 'auto';
  } catch (err) {
    log.warn('Nachdenk-Einstellung nicht lesbar, nehme auto:', err);
    return 'auto';
  }
}
