import { CALENDAR_MAX_SUBSCRIPTIONS } from '@gruenerator/contracts';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';

import { env } from '../../config/env.js';

import type { NextFunction, Request, Response } from 'express';

/**
 * Adding a calendar fetches an address of the person's choosing and parses what
 * comes back on the request thread: one full list per quarter of an hour.
 */
export const subscriptionAddLimiter = env.DISABLE_RATE_LIMITS
  ? (_req: Request, _res: Response, next: NextFunction) => next()
  : rateLimit({
      windowMs: 15 * 60 * 1000,
      max: CALENDAR_MAX_SUBSCRIPTIONS,
      standardHeaders: true,
      legacyHeaders: false,
      keyGenerator: (req) => req.user?.id ?? (req.ip ? ipKeyGenerator(req.ip) : 'anonymous'),
      message: {
        error: 'Zu viele Versuche. Bitte versuche es in einer Viertelstunde noch einmal.',
      },
    });
