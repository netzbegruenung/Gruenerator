/**
 * Welches Modell eine Stufe des Modellwählers für diese Person fährt
 * (Einstellungen → KI-Modelle, gespeichert unter
 * `profiles.user_defaults.chat.tierModels`). Die eine Stelle, die aus der
 * gewählten Stufe die Lane macht — für den Chat und das Notebook.
 */
import { type ReasoningPreference, reasoningPreferenceSchema } from '@gruenerator/contracts';
import { hasTierVariants, tierVariantLaneId } from '@gruenerator/core/models';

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
 * Ob diese Person den Chat nachdenken lässt (`user_defaults.chat.reasoning`).
 * Fehlt der Wert, ist er unbekannt oder ist das Profil nicht lesbar: `auto`.
 */
export async function reasoningPreferenceOf(
  userId: string | null | undefined
): Promise<ReasoningPreference> {
  if (!userId) return 'auto';
  try {
    const profile = await getProfileService().getProfileById(userId);
    const chat = profile?.user_defaults?.chat as Record<string, unknown> | undefined;
    const parsed = reasoningPreferenceSchema.safeParse(chat?.reasoning);
    return parsed.success ? parsed.data : 'auto';
  } catch (err) {
    log.warn('Nachdenk-Einstellung nicht lesbar, nehme auto:', err);
    return 'auto';
  }
}
