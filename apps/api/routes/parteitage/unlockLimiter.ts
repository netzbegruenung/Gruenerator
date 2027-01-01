import { shareLinkKey } from '@gruenerator/shared/utils';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';

import { env } from '../../config/env.js';

import type { NextFunction, Request, Response } from 'express';

const isRateLimitDisabled = env.DISABLE_RATE_LIMITS;

// Same bucket key as the other limiters in routes.ts: user when known, else /64-normalised IP.
const perUserOrIpKey = (req: Request): string =>
  req.user?.id ?? (req.ip ? ipKeyGenerator(req.ip) : 'anonymous');

// The bucket is user AND convention. Only the key part of the slug names the
// convention (see getConventionBySlug), the rest of it can be any text.
const perUserAndConventionKey = (req: Request): string => {
  const key = shareLinkKey(String(req.params['slug']));
  // Without a key no convention is found, so one bucket is enough for all of them.
  const convention = key && ('id' in key ? key.id.toLowerCase() : key.slugSuffix);
  return `${perUserOrIpKey(req)}:${convention ?? ''}`;
};

/**
 * Password guesses on `POST /api/parteitage/:slug/entsperren`: 10 failed attempts per
 * 15 min and user per Parteitag (successful unlocks do not count).
 * Mounted on exactly that route.
 */
export const parteitageUnlockLimiter = isRateLimitDisabled
  ? (_req: Request, _res: Response, next: NextFunction) => next()
  : rateLimit({
      windowMs: 15 * 60 * 1000,
      max: 10,
      standardHeaders: true,
      legacyHeaders: false,
      keyGenerator: perUserAndConventionKey,
      skipSuccessfulRequests: true,
      message: {
        success: false,
        code: 'RATE_LIMITED',
        message: 'Zu viele Versuche. Bitte versuche es später erneut.',
      },
    });
