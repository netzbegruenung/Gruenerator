/**
 * ts-rest router for the memory history of the API workers.
 *
 * `requireAuth` sits at the prefix `/api/auth/admin/server-memory`
 * (routes.ts); the handler checks `requireInstanceAdmin` itself.
 */
import { adminServerMemoryContract } from '@gruenerator/contracts';
import { createExpressEndpoints, initServer } from '@ts-rest/express';

import { readMemoryHistory } from '../../services/serverMemory/memoryHistory.js';
import { requireInstanceAdmin } from '../../utils/adminAuthz.js';
import { logContractValidationError } from '../../utils/contractValidationLogger.js';
import { getAuthedUser } from '../../utils/getAuthedUser.js';
import { createLogger } from '../../utils/logger.js';

import type { Application } from 'express';

const log = createLogger('adminServerMemoryContractRouter');

const s = initServer();

export const adminServerMemoryContractRouter = s.router(adminServerMemoryContract, {
  get: async ({ req, query }) => {
    const user = getAuthedUser(req);
    if (!(await requireInstanceAdmin(user.id, user.email))) {
      return {
        status: 403 as const,
        body: { success: false as const, message: 'Keine Admin-Berechtigung.' },
      };
    }
    try {
      return { status: 200 as const, body: await readMemoryHistory(query.range) };
    } catch (error) {
      log.error('[serverMemory.get] failed:', error);
      return {
        status: 500 as const,
        body: { success: false as const, message: 'Speicherverlauf konnte nicht geladen werden.' },
      };
    }
  },
});

export function mountAdminServerMemoryContractRouter(app: Application): void {
  createExpressEndpoints(adminServerMemoryContract, adminServerMemoryContractRouter, app, {
    requestValidationErrorHandler: logContractValidationError(log, 'adminServerMemoryContract'),
  });
}
