/**
 * ts-rest router for the admin view of the Friends-Community: shared sharepics
 * and social posts.
 *
 * `requireAuth` sits at the prefix `/api/auth/admin/sharepic-quality`
 * (routes.ts); each handler checks `requireInstanceAdmin` itself. Every read is
 * logged with the admin's id: the copies are other people's content.
 */
import { adminSharepicQualityContract } from '@gruenerator/contracts';
import { createExpressEndpoints, initServer } from '@ts-rest/express';

import { listCommunityPosts } from '../../services/friendsCommunity/communityPosts.js';
import { listSharepicSamples } from '../../services/sharepicQuality/sharepicQuality.js';
import { requireInstanceAdmin } from '../../utils/adminAuthz.js';
import { logContractValidationError } from '../../utils/contractValidationLogger.js';
import { getAuthedUser } from '../../utils/getAuthedUser.js';
import { createLogger } from '../../utils/logger.js';

import type { Application } from 'express';

const log = createLogger('adminSharepicQualityContractRouter');

const s = initServer();

export const adminSharepicQualityContractRouter = s.router(adminSharepicQualityContract, {
  list: async ({ req, query }) => {
    const user = getAuthedUser(req);
    if (!(await requireInstanceAdmin(user.id, user.email))) {
      return {
        status: 403 as const,
        body: { success: false as const, message: 'Keine Admin-Berechtigung.' },
      };
    }
    try {
      const body = await listSharepicSamples(query.cursor ?? null);
      log.info(`[sharepicQuality.list] admin=${user.id} items=${body.items.length}`);
      return { status: 200 as const, body };
    } catch (error) {
      log.error('[sharepicQuality.list] failed:', error);
      return {
        status: 500 as const,
        body: { success: false as const, message: 'Die Sharepics konnten nicht geladen werden.' },
      };
    }
  },
  listPosts: async ({ req, query }) => {
    const user = getAuthedUser(req);
    if (!(await requireInstanceAdmin(user.id, user.email))) {
      return {
        status: 403 as const,
        body: { success: false as const, message: 'Keine Admin-Berechtigung.' },
      };
    }
    try {
      const body = await listCommunityPosts(query.cursor ?? null);
      log.info(`[sharepicQuality.listPosts] admin=${user.id} items=${body.items.length}`);
      return { status: 200 as const, body };
    } catch (error) {
      log.error('[sharepicQuality.listPosts] failed:', error);
      return {
        status: 500 as const,
        body: { success: false as const, message: 'Die Posts konnten nicht geladen werden.' },
      };
    }
  },
});

export function mountAdminSharepicQualityContractRouter(app: Application): void {
  createExpressEndpoints(adminSharepicQualityContract, adminSharepicQualityContractRouter, app, {
    requestValidationErrorHandler: logContractValidationError(log, 'adminSharepicQualityContract'),
  });
}
