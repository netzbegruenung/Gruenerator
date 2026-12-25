import {
  LEGACY_TEXT_MODEL_ALIASES,
  TEXT_MODEL_IDS,
  TEXT_MODEL_BY_ID,
  isModelEnabledByDefault,
  resolveTextModelId,
  type LegacyTextModelId,
  type TextModelId,
} from '@gruenerator/shared/models';

import { PANDA_MODEL_ID, isPandaEntitled } from './pandaEntitlement.js';
import { getProfileService } from './ProfileService.js';
import { TEST_MODEL_ID, isTestLaneEntitled } from './testLaneEntitlement.js';

import type { UserProfile } from './types.js';

export interface ModelPreference {
  enabled: boolean;
}

export type ModelPreferencesMap = Record<TextModelId, ModelPreference>;

const USER_DEFAULTS_KEY = 'models';

function isStoredPreference(value: unknown): value is ModelPreference {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    typeof (value as Record<string, unknown>).enabled === 'boolean'
  );
}

function resolvePreference(stored: unknown, modelId: TextModelId): ModelPreference {
  if (isStoredPreference(stored)) {
    return { enabled: stored.enabled };
  }
  return { enabled: isModelEnabledByDefault(modelId) };
}

export function getDefaultModelPreferences(): ModelPreferencesMap {
  const result = {} as ModelPreferencesMap;
  for (const id of TEXT_MODEL_IDS) {
    result[id] = { enabled: isModelEnabledByDefault(id) };
  }
  return result;
}

export async function getModelPreferencesForUser(
  userId: string,
  preloadedProfile?: UserProfile | null
): Promise<ModelPreferencesMap> {
  const profile =
    preloadedProfile !== undefined
      ? preloadedProfile
      : await getProfileService().getProfileById(userId);

  const stored = (profile?.user_defaults?.[USER_DEFAULTS_KEY] ?? {}) as Record<string, unknown>;

  const result = {} as ModelPreferencesMap;
  for (const id of TEXT_MODEL_IDS) {
    result[id] = resolvePreference(stored[id] ?? legacyStored(stored, id), id);
  }
  // Panda is not the person's choice to switch on: without an unlock it stays
  // off whatever they stored. With one it shows up right away (the catalog's
  // `offByDefault` only keeps it out of the agent editor and the defaults), and
  // they can still hide it themselves.
  const pandaStored = stored[PANDA_MODEL_ID];
  result[PANDA_MODEL_ID] = {
    enabled:
      isPandaEntitled(profile?.panda_enabled) &&
      (isStoredPreference(pandaStored) ? pandaStored.enabled : true),
  };
  // The test lane: on for instance admins and the dev bypass, off for
  // everyone else whatever they stored.
  const testStored = stored[TEST_MODEL_ID];
  result[TEST_MODEL_ID] = {
    enabled:
      (await isTestLaneEntitled(userId, profile?.email)) &&
      (isStoredPreference(testStored) ? testStored.enabled : true),
  };
  return result;
}

/** Die Modelle, die dieses Konto einschalten darf: alle außer Panda und Test ohne Freigabe. */
export async function getAvailableModelIds(
  userId: string,
  preloadedProfile?: UserProfile | null
): Promise<TextModelId[]> {
  const profile =
    preloadedProfile !== undefined
      ? preloadedProfile
      : await getProfileService().getProfileById(userId);
  const panda = isPandaEntitled(profile?.panda_enabled);
  const test = await isTestLaneEntitled(userId, profile?.email);
  return TEXT_MODEL_IDS.filter(
    (id) => (id !== PANDA_MODEL_ID || panda) && (id !== TEST_MODEL_ID || test)
  );
}

/**
 * Der unter einer Vendor-ID abgelegte Wert derselben Lane.
 *
 * Ohne das verliert jeder, der ein Modell abgeschaltet hatte, diese
 * Einstellung in dem Moment, in dem die Lane umbenannt wird — der neue
 * Schlüssel fehlt im Profil und fällt auf „an" zurück. Gelesen wird nur, nicht
 * migriert: der nächste Schaltvorgang schreibt ohnehin unter der neuen ID.
 */
function legacyStored(stored: Record<string, unknown>, id: TextModelId): unknown {
  for (const [legacyId, target] of Object.entries(LEGACY_TEXT_MODEL_ALIASES)) {
    if (target === id) {
      const value = stored[legacyId];
      if (value !== undefined) return value;
    }
  }
  return undefined;
}

/**
 * Ein alter Client schickt weiter seine Vendor-ID (das Contract-Enum nimmt sie
 * an, siehe schemas/modelPreferences.ts). Geschrieben wird trotzdem unter der
 * Lane, sonst legte er einen zweiten Schlüssel für dieselbe Sache an.
 */
export async function setModelPreference(
  userId: string,
  modelId: TextModelId | LegacyTextModelId,
  enabled: boolean
): Promise<ModelPreferencesMap> {
  const resolved = resolveTextModelId(modelId);
  if (!resolved || !TEXT_MODEL_BY_ID[resolved]) {
    throw new Error(`Unknown modelId: ${modelId}`);
  }
  if (resolved === PANDA_MODEL_ID && enabled) {
    const profile = await getProfileService().getProfileById(userId);
    if (!isPandaEntitled(profile?.panda_enabled)) {
      throw new Error('Panda is not unlocked for this account');
    }
  }
  if (resolved === TEST_MODEL_ID && enabled && !(await isTestLaneEntitled(userId))) {
    throw new Error('The test lane is for instance admins only');
  }
  await getProfileService().updateUserDefault(userId, USER_DEFAULTS_KEY, resolved, { enabled });
  return getModelPreferencesForUser(userId);
}

export function isModelEnabledForUser(prefs: ModelPreferencesMap, modelId: TextModelId): boolean {
  return prefs[modelId]?.enabled ?? isModelEnabledByDefault(modelId);
}
