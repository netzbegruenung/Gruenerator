/**
 * ts-rest router for the offboarding admin tab: Grüne-API status, a preview of
 * who is waiting, and starting / listing runs. The only door to the
 * offboarding — there is no cron and no token endpoint any more.
 *
 * `requireAuth` sits at the prefix `/api/auth/admin/offboarding` (routes.ts);
 * every handler checks `requireInstanceAdmin` itself.
 */
import { adminOffboardingContract } from '@gruenerator/contracts';
import { createExpressEndpoints, initServer } from '@ts-rest/express';

import { env } from '../../config/env.js';
import { OffboardingService } from '../../services/admin/OffboardingService.js';
import {
  listOffboardingRuns,
  OffboardingAlreadyRunningError,
  startOffboardingRun,
} from '../../services/admin/offboardingRuns.js';
import { requireInstanceAdmin } from '../../utils/adminAuthz.js';
import { logContractValidationError } from '../../utils/contractValidationLogger.js';
import { toUserFacingMessage } from '../../utils/errors/index.js';
import { getAuthedUser } from '../../utils/getAuthedUser.js';
import { createLogger } from '../../utils/logger.js';

import type { Application, Request } from 'express';

const log = createLogger('adminOffboardingContractRouter');

const FORBIDDEN = {
  status: 403 as const,
  body: { success: false as const, message: 'Keine Admin-Berechtigung.' },
};

const fail = <S extends 409 | 500 | 502>(status: S, message: string) => ({
  status,
  body: { success: false as const, message },
});

const s = initServer();

async function adminId(req: Request): Promise<string | null> {
  const user = getAuthedUser(req);
  return (await requireInstanceAdmin(user.id, user.email)) ? user.id : null;
}

function configError(): string | null {
  try {
    OffboardingService.validateConfig();
    return null;
  } catch (error) {
    return toUserFacingMessage(error as Error);
  }
}

export const adminOffboardingContractRouter = s.router(adminOffboardingContract, {
  getStatus: async ({ req }) => {
    if (!(await adminId(req))) return FORBIDDEN;
    const base = {
      apiBaseUrl: env.GRUENE_API_BASEURL || 'https://app.gruene.de',
      serviceName: env.GRUENE_API_USERNAME || null,
    };
    const missing = configError();
    if (missing) {
      return {
        status: 200 as const,
        body: { ...base, configured: false, apiReachable: false, message: missing },
      };
    }
    try {
      await new OffboardingService().probeConnectivity();
      return {
        status: 200 as const,
        body: { ...base, configured: true, apiReachable: true, message: null },
      };
    } catch (error) {
      log.warn('[adminOffboarding.getStatus] probe failed:', (error as Error).message);
      return {
        status: 200 as const,
        body: {
          ...base,
          configured: true,
          apiReachable: false,
          message: `Grüne-API nicht erreichbar oder Zugang abgelehnt: ${(error as Error).message}`,
        },
      };
    }
  },

  getPreview: async ({ req }) => {
    if (!(await adminId(req))) return FORBIDDEN;
    const missing = configError();
    if (missing) return fail(500, missing);
    try {
      const preview = await new OffboardingService().previewOffboarding();
      return { status: 200 as const, body: preview };
    } catch (error) {
      log.error('[adminOffboarding.getPreview] failed:', error);
      return fail(502, `Die Grüne-API hat die Liste nicht geliefert: ${(error as Error).message}`);
    }
  },

  listRuns: async ({ req }) => {
    if (!(await adminId(req))) return FORBIDDEN;
    try {
      return { status: 200 as const, body: { runs: await listOffboardingRuns() } };
    } catch (error) {
      log.error('[adminOffboarding.listRuns] failed:', error);
      return fail(500, 'Die Läufe konnten nicht geladen werden.');
    }
  },

  startRun: async ({ req }) => {
    const userId = await adminId(req);
    if (!userId) return FORBIDDEN;
    try {
      return { status: 202 as const, body: await startOffboardingRun(userId) };
    } catch (error) {
      if (error instanceof OffboardingAlreadyRunningError) return fail(409, error.message);
      log.error('[adminOffboarding.startRun] failed:', error);
      return fail(500, toUserFacingMessage(error as Error));
    }
  },
});

export function mountAdminOffboardingContractRouter(app: Application): void {
  createExpressEndpoints(adminOffboardingContract, adminOffboardingContractRouter, app, {
    requestValidationErrorHandler: logContractValidationError(log, 'adminOffboardingContract'),
  });
}
