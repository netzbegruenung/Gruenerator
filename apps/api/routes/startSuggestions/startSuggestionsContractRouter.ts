/**
 * ts-rest contract router for the personal suggestions under the start
 * composer (`/api/start-suggestions`). Auth sits on the prefix in routes.ts.
 */
import { startSuggestionsContract } from '@gruenerator/contracts';
import { createExpressEndpoints, initServer } from '@ts-rest/express';

import { getStartSuggestions } from '../../services/startSuggestions/service.js';
import { logContractValidationError } from '../../utils/contractValidationLogger.js';
import { getAuthedUser } from '../../utils/getAuthedUser.js';
import { createLogger } from '../../utils/logger.js';

import type { Application } from 'express';

const log = createLogger('startSuggestionsContractRouter');

const INTERNAL = { message: 'Vorschläge sind gerade nicht erreichbar.' };

const s = initServer();

export const startSuggestionsContractRouter = s.router(startSuggestionsContract, {
  list: async (args) => {
    try {
      const body = await getStartSuggestions(getAuthedUser(args.req).id);
      return { status: 200 as const, body };
    } catch (error) {
      log.error('[startSuggestions.list] Error:', error);
      return { status: 500 as const, body: INTERNAL };
    }
  },
});

export function mountStartSuggestionsContractRouter(app: Application): void {
  createExpressEndpoints(startSuggestionsContract, startSuggestionsContractRouter, app, {
    requestValidationErrorHandler: logContractValidationError(log, 'startSuggestionsContract'),
  });
}
