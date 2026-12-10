/**
 * ts-rest router for the render benchmark of animated reels: start a test
 * render on the reel-render worker, poll it, list the last runs.
 *
 * `requireAuth` sits at the prefix `/api/auth/admin/render-benchmark`
 * (routes.ts); every handler checks `requireInstanceAdmin` itself.
 */
import { adminRenderBenchmarkContract } from '@gruenerator/contracts';
import { createExpressEndpoints, initServer } from '@ts-rest/express';

import {
  type BenchmarkRedis,
  getBenchmark,
  listBenchmarks,
  startBenchmark,
} from '../../services/renderBenchmark/renderBenchmarkStore.js';
import { requireInstanceAdmin } from '../../utils/adminAuthz.js';
import { logContractValidationError } from '../../utils/contractValidationLogger.js';
import { getAuthedUser } from '../../utils/getAuthedUser.js';
import { createLogger } from '../../utils/logger.js';
import { redisClient } from '../../utils/redis/index.js';

import type { Application, Request } from 'express';

const log = createLogger('adminRenderBenchmarkContractRouter');

const redis: BenchmarkRedis = redisClient;

const FORBIDDEN = {
  status: 403 as const,
  body: { success: false as const, message: 'Keine Admin-Berechtigung.' },
};

const serverError = (message: string) => ({
  status: 500 as const,
  body: { success: false as const, message },
});

const s = initServer();

async function adminId(req: Request): Promise<string | null> {
  const user = getAuthedUser(req);
  return (await requireInstanceAdmin(user.id, user.email)) ? user.id : null;
}

export const adminRenderBenchmarkContractRouter = s.router(adminRenderBenchmarkContract, {
  list: async ({ req }) => {
    if (!(await adminId(req))) return FORBIDDEN;
    try {
      return { status: 200 as const, body: await listBenchmarks(redis) };
    } catch (error) {
      log.error('[renderBenchmark.list] failed:', error);
      return serverError('Benchmarks konnten nicht geladen werden.');
    }
  },

  start: async ({ req, body }) => {
    const userId = await adminId(req);
    if (!userId) return FORBIDDEN;
    try {
      const result = await startBenchmark(redis, body);
      if (!result.ok) {
        return {
          status: result.status,
          body: { success: false as const, message: result.message },
        };
      }
      log.info('[renderBenchmark.start]', { adminId: userId, id: result.id, ...body });
      return { status: 200 as const, body: { id: result.id } };
    } catch (error) {
      log.error('[renderBenchmark.start] failed:', error);
      return serverError('Benchmark konnte nicht gestartet werden.');
    }
  },

  get: async ({ req, params }) => {
    if (!(await adminId(req))) return FORBIDDEN;
    try {
      const job = await getBenchmark(redis, params.id);
      if (!job) {
        return {
          status: 404 as const,
          body: { success: false as const, message: 'Benchmark nicht gefunden.' },
        };
      }
      return { status: 200 as const, body: job };
    } catch (error) {
      log.error('[renderBenchmark.get] failed:', error);
      return serverError('Benchmark konnte nicht geladen werden.');
    }
  },
});

export function mountAdminRenderBenchmarkContractRouter(app: Application): void {
  createExpressEndpoints(adminRenderBenchmarkContract, adminRenderBenchmarkContractRouter, app, {
    requestValidationErrorHandler: logContractValidationError(log, 'adminRenderBenchmarkContract'),
  });
}
