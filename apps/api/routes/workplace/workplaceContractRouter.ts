/**
 * ts-rest contract router for GET /api/workplace: the Workplace's sections and
 * format tiles for the signed-in person (`buildWorkplaceManifest` in
 * `@gruenerator/shared/studio`, the same function the clients fall back to).
 *
 * What only the server knows goes in here: this instance, the person's admin
 * flag as the auth middleware resolved it (env admins included), what the account
 * is unlocked for, and which
 * pages the app's web viewer may open, from the WebView handoff allowlist. The
 * last one lets an app binary open a tile it was built without.
 *
 * `requireAuth` is applied at the /api/workplace prefix in routes.ts.
 */
import { workplaceContract } from '@gruenerator/contracts';
import { buildWorkplaceManifest } from '@gruenerator/shared/studio';
import { createExpressEndpoints, initServer } from '@ts-rest/express';

import { CURRENT_INSTANCE } from '../../config/instance.js';
import { validateRedirectTarget } from '../../plugins/webViewHandoffRedirect.js';
import { hasEarlyAccess } from '../../services/earlyAccess/earlyAccess.js';
import { isUserSitesEntitled } from '../../services/user/sitesEntitlement.js';
import { logContractValidationError } from '../../utils/contractValidationLogger.js';
import { getAuthedUser } from '../../utils/getAuthedUser.js';
import { createLogger } from '../../utils/logger.js';

import type { Application } from 'express';

const log = createLogger('workplaceContract');

const isEmbeddable = (href: string): boolean => validateRedirectTarget(href).ok;

const s = initServer();

export const workplaceContractRouter = s.router(workplaceContract, {
  getManifest: async (args) => {
    try {
      const user = getAuthedUser(args.req);
      // Without an answer the page loses one tile, not its tiles.
      const unknown = (error: unknown) => {
        log.warn('[workplaceContract.getManifest] unlock unknown:', error);
        return false;
      };
      const isAdmin = user.is_admin === true;
      const [hasSites, hasKiSchnitt] = await Promise.all([
        isUserSitesEntitled(user.id).catch(unknown),
        isAdmin || hasEarlyAccess(user.id, 'studio-ki-schnitt', user.email).catch(unknown),
      ]);
      const body = buildWorkplaceManifest(
        { instance: CURRENT_INSTANCE, isAdmin, hasSites, hasKiSchnitt },
        isEmbeddable
      );
      return { status: 200 as const, body };
    } catch (error) {
      log.error('[workplaceContract.getManifest] Error:', error);
      return { status: 500 as const, body: { error: 'Failed to build the workplace' } };
    }
  },
});

export function mountWorkplaceContractRouter(app: Application): void {
  createExpressEndpoints(workplaceContract, workplaceContractRouter, app, {
    requestValidationErrorHandler: logContractValidationError(log, 'workplaceContract'),
  });
}
