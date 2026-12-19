/**
 * Who may use the „Test" model lane — the route for trying new models in the
 * real chat before any of them becomes a tier.
 *
 * Instance admins, and the dev bypass user on a development server. Nobody
 * else, and no per-account switch: unlike Panda this lane is not a product
 * tier, its model changes with the test.
 */

import { type TextModelId } from '@gruenerator/shared/models';

import { DEV_BYPASS_USER_ID } from '../../config/devAuthBypass.js';
import { env } from '../../config/env.js';
import { isInstanceAdmin } from '../../utils/adminAuthz.js';
import { createLogger } from '../../utils/logger.js';

const log = createLogger('testLaneEntitlement');

export const TEST_MODEL_ID = 'gruenerator-test' satisfies TextModelId;

/** Where a request for the test lane lands without the right: the Gemma answer lane. */
const TEST_DENIED_FALLBACK = 'gruenerator-medium' satisfies TextModelId;

export async function isTestLaneEntitled(
  userId: string | null | undefined,
  email?: string | null
): Promise<boolean> {
  if (!userId) return false;
  if (
    env.NODE_ENV === 'development' &&
    env.ALLOW_DEV_AUTH_BYPASS &&
    userId === DEV_BYPASS_USER_ID
  ) {
    return true;
  }
  return isInstanceAdmin(userId, email);
}

/**
 * The model id a request may use. Everything but the test lane passes without
 * a lookup; the test lane without the right becomes the Gemma answer lane.
 */
export async function gateTestModelId<T extends string | null | undefined>(
  modelId: T,
  userId: string | null | undefined
): Promise<T | typeof TEST_DENIED_FALLBACK> {
  if (modelId !== TEST_MODEL_ID) return modelId;
  if (await isTestLaneEntitled(userId)) return modelId;
  log.warn(`Test lane requested without the right (user=${userId ?? 'anonymous'}) — serving Gemma`);
  return TEST_DENIED_FALLBACK;
}
