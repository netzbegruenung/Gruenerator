/**
 * Welches Modell die Sharepics dieser Person entwirft (Einstellungen →
 * KI-Modelle, gespeichert unter `profiles.user_defaults.sharepic.model`).
 */
import { sharepicModelFor, type SharepicModel } from '@gruenerator/core/models';

import { createLogger } from '../../utils/logger.js';

import { getProfileService } from './ProfileService.js';

const log = createLogger('sharepicModelChoice');

export async function sharepicModelOf(userId: string | null): Promise<SharepicModel> {
  if (!userId) return sharepicModelFor(null);
  try {
    const profile = await getProfileService().getProfileById(userId);
    return sharepicModelFor(profile?.user_defaults?.sharepic?.model);
  } catch (err) {
    // Die Wahl ist Komfort: ohne Profil entwirft die Voreinstellung.
    log.warn('Modellwahl für Sharepics nicht lesbar, nehme die Voreinstellung:', err);
    return sharepicModelFor(null);
  }
}
