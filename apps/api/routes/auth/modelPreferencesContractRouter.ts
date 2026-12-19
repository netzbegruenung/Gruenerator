/**
 * ts-rest contract router for AI model preferences.
 *
 *   - GET   /api/auth/profile/model-preferences
 *   - PATCH /api/auth/profile/model-preferences
 *   - GET   /api/auth/profile/model-routing
 *
 * Auth: requireAuth must be applied at /api/auth/profile before this mount.
 */

import { modelPreferencesContract } from '@gruenerator/contracts';
import { createExpressEndpoints, initServer } from '@ts-rest/express';

import { buildRoutingOverview } from '../../services/ai/routingOverview.js';
import { getImageModelForUser } from '../../services/user/imageModelPreference.js';
import {
  getAvailableModelIds,
  getModelPreferencesForUser,
  getDefaultModelPreferences,
  setModelPreference,
} from '../../services/user/modelPreferences.js';
import { logContractValidationError } from '../../utils/contractValidationLogger.js';
import { getAuthedUser } from '../../utils/getAuthedUser.js';
import { createLogger } from '../../utils/logger.js';

import type { Application } from 'express';

const log = createLogger('modelPreferencesContractRouter');

const s = initServer();

export const modelPreferencesContractRouter = s.router(modelPreferencesContract, {
  getPreferences: async (args) => {
    try {
      const userId = getAuthedUser(args.req).id;
      const [preferences, available] = await Promise.all([
        getModelPreferencesForUser(userId),
        getAvailableModelIds(userId),
      ]);
      const defaults = getDefaultModelPreferences();
      return { status: 200 as const, body: { success: true, preferences, defaults, available } };
    } catch (error) {
      log.error('[modelPreferencesContract.getPreferences] Error:', error);
      return { status: 500 as const, body: { error: 'Failed to load model preferences' } };
    }
  },

  getRouting: async (args) => {
    try {
      const userId = getAuthedUser(args.req).id;
      const [preferences, imageModel] = await Promise.all([
        getModelPreferencesForUser(userId),
        getImageModelForUser(userId),
      ]);
      const visibleModelIds = new Set(
        (Object.keys(preferences) as (keyof typeof preferences)[]).filter(
          (id) => preferences[id].enabled
        )
      );
      return { status: 200 as const, body: buildRoutingOverview({ visibleModelIds, imageModel }) };
    } catch (error) {
      log.error('[modelPreferencesContract.getRouting] Error:', error);
      return { status: 500 as const, body: { error: 'Failed to load model routing' } };
    }
  },

  updatePreference: async (args) => {
    try {
      const userId = getAuthedUser(args.req).id;
      const { modelId, enabled } = args.body;
      const preferences = await setModelPreference(userId, modelId, enabled);
      const available = await getAvailableModelIds(userId);
      const defaults = getDefaultModelPreferences();
      return { status: 200 as const, body: { success: true, preferences, defaults, available } };
    } catch (error) {
      log.error('[modelPreferencesContract.updatePreference] Error:', error);
      return { status: 500 as const, body: { error: 'Failed to update model preferences' } };
    }
  },
});

export function mountModelPreferencesContractRouter(app: Application): void {
  createExpressEndpoints(modelPreferencesContract, modelPreferencesContractRouter, app, {
    requestValidationErrorHandler: logContractValidationError(log, 'modelPreferencesContract'),
  });
}
