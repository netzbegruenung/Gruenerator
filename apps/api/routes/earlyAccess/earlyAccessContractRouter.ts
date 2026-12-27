/**
 * ts-rest router for „Next“ (early access): own requests under
 * `/api/early-access`, the admin list under `/api/admin/early-access`.
 * `requireAuth` sits at both prefixes (routes.ts); every admin handler checks
 * `requireInstanceAdmin` itself.
 */
import { earlyAccessContract } from '@gruenerator/contracts';
import { createExpressEndpoints, initServer } from '@ts-rest/express';

import {
  listAllEarlyAccess,
  listOwnEarlyAccess,
  replaceEarlyAccessRequests,
  setEarlyAccessGranted,
} from '../../services/earlyAccess/earlyAccess.js';
import { requireInstanceAdmin } from '../../utils/adminAuthz.js';
import { logContractValidationError } from '../../utils/contractValidationLogger.js';
import { getAuthedUser } from '../../utils/getAuthedUser.js';
import { createLogger } from '../../utils/logger.js';

import type { Application, Request } from 'express';

const log = createLogger('earlyAccessContract');

const FORBIDDEN = { status: 403 as const, body: { error: 'Keine Admin-Berechtigung.' } };
const failed = (error: string) => ({ status: 500 as const, body: { error } });

const s = initServer();

async function adminId(req: Request): Promise<string | null> {
  const user = getAuthedUser(req);
  return (await requireInstanceAdmin(user.id, user.email)) ? user.id : null;
}

export const earlyAccessContractRouter = s.router(earlyAccessContract, {
  list: async ({ req }) => {
    try {
      const entries = await listOwnEarlyAccess(getAuthedUser(req).id);
      return { status: 200 as const, body: { entries } };
    } catch (error) {
      log.error('[earlyAccess.list] failed:', error);
      return failed('Deine Auswahl konnte nicht geladen werden.');
    }
  },

  update: async ({ req, body }) => {
    try {
      const entries = await replaceEarlyAccessRequests(getAuthedUser(req).id, body.features);
      return { status: 200 as const, body: { entries } };
    } catch (error) {
      log.error('[earlyAccess.update] failed:', error);
      return failed('Deine Auswahl konnte nicht gespeichert werden.');
    }
  },

  adminList: async ({ req }) => {
    try {
      if (!(await adminId(req))) return FORBIDDEN;
      return { status: 200 as const, body: { entries: await listAllEarlyAccess() } };
    } catch (error) {
      log.error('[earlyAccess.adminList] failed:', error);
      return failed('Die Anfragen konnten nicht geladen werden.');
    }
  },

  adminSetGranted: async ({ req, params, body }) => {
    try {
      const admin = await adminId(req);
      if (!admin) return FORBIDDEN;
      const found = await setEarlyAccessGranted(params.userId, params.feature, body.granted, admin);
      if (!found) return { status: 404 as const, body: { error: 'Diese Anfrage gibt es nicht.' } };
      log.info(
        `admin ${admin} ${body.granted ? 'granted' : 'revoked'} ${params.feature} for ${params.userId}`
      );
      return {
        status: 200 as const,
        body: { status: body.granted ? ('granted' as const) : ('requested' as const) },
      };
    } catch (error) {
      log.error('[earlyAccess.adminSetGranted] failed:', error);
      return failed('Die Freischaltung ist fehlgeschlagen.');
    }
  },
});

export function mountEarlyAccessContractRouter(app: Application): void {
  createExpressEndpoints(earlyAccessContract, earlyAccessContractRouter, app, {
    requestValidationErrorHandler: logContractValidationError(log, 'earlyAccessContract'),
  });
}
