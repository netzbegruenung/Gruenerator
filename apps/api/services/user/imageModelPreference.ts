import {
  IMAGE_MODEL_BY_ID,
  DEFAULT_IMAGE_MODEL_ID,
  type ImageModelId,
} from '@gruenerator/shared/models';

import { currentRestrictLarge4 } from '../ai/modelCostPolicy.js';

import { getProfileService } from './ProfileService.js';

import type { UserProfile } from './types.js';

const USER_DEFAULTS_KEY = 'image_model';
const DEFAULT_FIELD = 'default';

/**
 * DE-Modellkosten-Regel, Bildteil (Plan 2026-12-15-de-modellkosten.md): für DE
 * ausserhalb der BGSt ist FLUX.2 [klein] über Melious (`regolo-image`) der
 * Standard für kompatible Bildaufgaben. Teure BFL-Bilder (flux-*) nur nach
 * bewusster Wahl — eine explizit im Request gewählte Modell-ID oder eine
 * gespeicherte Profil-Voreinstellung zählen als solche.
 */
const DE_IMAGE_DEFAULT: ImageModelId = 'regolo-image';

function isImageModelId(value: unknown): value is ImageModelId {
  return typeof value === 'string' && value in IMAGE_MODEL_BY_ID;
}

export async function getImageModelForUser(
  userId: string,
  preloadedProfile?: UserProfile | null
): Promise<ImageModelId> {
  const profile =
    preloadedProfile !== undefined
      ? preloadedProfile
      : await getProfileService().getProfileById(userId);

  const stored = profile?.user_defaults?.[USER_DEFAULTS_KEY] as Record<string, unknown> | undefined;
  const value = stored?.[DEFAULT_FIELD];
  if (isImageModelId(value)) return value;
  return currentRestrictLarge4() ? DE_IMAGE_DEFAULT : DEFAULT_IMAGE_MODEL_ID;
}

export async function setImageModelForUser(
  userId: string,
  modelId: ImageModelId
): Promise<ImageModelId> {
  if (!IMAGE_MODEL_BY_ID[modelId]) {
    throw new Error(`Unknown image modelId: ${modelId}`);
  }
  await getProfileService().updateUserDefault(userId, USER_DEFAULTS_KEY, DEFAULT_FIELD, modelId);
  return modelId;
}
