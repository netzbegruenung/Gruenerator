/**
 * Daily AI quota per account, for metered products.
 *
 * Not `rateLimitMiddleware`: that one checks and counts in separate steps, does
 * not count streams and lets requests through when Redis fails. Here `INCR` is
 * atomic and comes first, so two requests for the last free slot cannot both
 * pass, and no answer from Redis means no AI request.
 */
import { createLogger } from '../utils/logger.js';

import type { ProductDefinition } from '@gruenerator/shared/products';
import type { Application, RequestHandler } from 'express';

const log = createLogger('dailyAiQuota');

/** Read by `packages/chat/src/runtime/streamErrorMessage.ts`. */
export const DAILY_LIMIT_CODE = 'DAILY_LIMIT';
export const DAILY_LIMIT_MESSAGE = 'Dein Tageskontingent ist aufgebraucht. Morgen geht es weiter.';
const KEY_TTL_SECONDS = 48 * 60 * 60;
/** A disconnected client queues commands until it reconnects. */
const REDIS_TIMEOUT_MS = 2000;

export interface DailyAiQuotaDeps {
  redis: {
    incr(key: string): Promise<unknown>;
    expire(key: string, seconds: number): Promise<unknown>;
  };
  limit: number;
  now(): Date;
}

const berlinDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin' });

function withTimeout<T>(promise: Promise<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Redis timeout')), REDIS_TIMEOUT_MS);
    promise.then(resolve, reject).finally(() => clearTimeout(timer));
  });
}

/** Takes one slot; what a WebSocket upgrade calls, which Express never sees. */
export async function countRequest(deps: DailyAiQuotaDeps, userId: string): Promise<number> {
  const key = `ai_quota:${userId}:${berlinDay.format(deps.now())}`;
  const count = Number(await withTimeout(deps.redis.incr(key)));
  if (count === 1) await withTimeout(deps.redis.expire(key, KEY_TTL_SECONDS));
  return count;
}

/** Must run after `requireAuth`. */
export function dailyAiQuota(deps: DailyAiQuotaDeps): RequestHandler {
  return (req, res, next) => {
    const userId = req.user?.id;
    if (!userId) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    countRequest(deps, userId).then(
      (count) => {
        if (count <= deps.limit) {
          next();
          return;
        }
        // The header is for the chat client, which builds its text without
        // reading the body.
        res.setHeader('X-Error-Code', DAILY_LIMIT_CODE);
        res.status(429).json({
          error: 'Daily limit reached',
          code: DAILY_LIMIT_CODE,
          message: DAILY_LIMIT_MESSAGE,
        });
      },
      (error: unknown) => {
        log.error('[dailyAiQuota] counter unavailable:', error);
        res.status(503).json({ error: 'Service temporarily unavailable' });
      }
    );
  };
}

/**
 * Returns the mount function for AI entry points. All paths it mounts share one
 * counter; for an unmetered product it mounts nothing.
 */
export function createAiMeter(
  app: Application,
  product: ProductDefinition,
  deps: DailyAiQuotaDeps
) {
  const quota = dailyAiQuota(deps);
  return (path: string, ...guards: RequestHandler[]): void => {
    if (product.metered) app.post(path, ...guards, quota);
  };
}
