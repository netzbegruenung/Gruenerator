import {
  IMAGE_MODEL_BY_ID,
  DEFAULT_IMAGE_MODEL_ID,
  type ImageModelId,
} from '@gruenerator/shared/models';

import { currentRestrictImageCost } from '../ai/modelCostPolicy.js';
// DB-freies Modul: die reine Modellwahl (DE_IMAGE_DEFAULT/deImageEditModel)
// liegt in flux/referenceImages, damit sceneBackground & Co. keinen
// ProfileService samt DB/Qdrant importieren (Review #6639 Runde 5).
import { DE_IMAGE_DEFAULT } from '../flux/referenceImages.js';

import { getProfileService } from './ProfileService.js';

import type { UserProfile } from './types.js';

const USER_DEFAULTS_KEY = 'image_model';
const DEFAULT_FIELD = 'default';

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
  return currentRestrictImageCost() ? DE_IMAGE_DEFAULT : DEFAULT_IMAGE_MODEL_ID;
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
