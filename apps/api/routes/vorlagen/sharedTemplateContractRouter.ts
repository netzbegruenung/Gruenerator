/**
 * ts-rest contract router for the link-shared view of a Grünerator-Vorlage.
 *
 * Mixed auth: mounted under `/api/vorlagen` with `optionalAuth`, so `req.user`
 * may be undefined. Per the getAuthedUser docs this router uses the explicit
 * `| undefined` guard instead of the throwing helper — an anonymous visitor is
 * an expected branch here, not a misconfiguration.
 *
 * Visibility is read off the frozen SNAPSHOT canvas, not off the template row.
 * That is deliberate: "using" a Vorlage clones the snapshot, so the snapshot's
 * `share_mode` is the thing that actually decides who may use it, and it is the
 * same column the document share dialog writes. The gallery axis
 * (`is_private` + `status`, admin-reviewed) is independent and is NOT consulted
 * here — sharing a Vorlage with a group or by link needs no review.
 */

import { sharedTemplateContract } from '@gruenerator/contracts';
import { createExpressEndpoints, initServer } from '@ts-rest/express';

import { loadSharedTemplate } from '../../services/templates/sharedTemplateLoader.js';
import { logContractValidationError } from '../../utils/contractValidationLogger.js';
import { createLogger } from '../../utils/logger.js';

import type { UserProfile } from '../../services/user/types.js';
import type { Application } from 'express';

const log = createLogger('sharedTemplateContractRouter');

const notFound = {
  status: 404 as const,
  body: { success: false as const, message: 'Diese Vorlage gibt es nicht (mehr).' },
};

const s = initServer();

export const sharedTemplateContractRouter = s.router(sharedTemplateContract, {
  getShared: async (args) => {
    try {
      const viewerId = (args.req.user as UserProfile | undefined)?.id ?? null;
      const found = await loadSharedTemplate(args.params.id, viewerId);
      if (found.kind === 'not_found') return notFound;
      if (found.kind === 'needs_login') {
        return {
          status: 401 as const,
          body: {
            success: false as const,
            message: 'Diese Vorlage ist nur mit Anmeldung sichtbar.',
          },
        };
      }
      return { status: 200 as const, body: { success: true as const, data: found.data } };
    } catch (error) {
      log.error('[sharedTemplateContract.getShared] Error:', error);
      return {
        status: 500 as const,
        body: { success: false as const, message: 'Vorlage konnte nicht geladen werden.' },
      };
    }
  },
});

/**
 * Mount the shared-Vorlage contract router. Call from routes.ts with
 * `optionalAuth` (never requireAuth) applied at the /api/vorlagen prefix, and
 * BEFORE the legacy vorlagenApi router.
 */
export function mountSharedTemplateContractRouter(app: Application): void {
  createExpressEndpoints(sharedTemplateContract, sharedTemplateContractRouter, app, {
    requestValidationErrorHandler: logContractValidationError(log, 'sharedTemplateContract'),
  });
}
