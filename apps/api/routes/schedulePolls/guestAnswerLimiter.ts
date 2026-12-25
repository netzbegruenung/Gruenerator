import rateLimit, { ipKeyGenerator } from 'express-rate-limit';

import { env } from '../../config/env.js';

import type { NextFunction, Request, Response } from 'express';

/**
 * Writing to a poll through its public link: 60 per 15 min and address (people
 * with an account: per account), enough for a room full of guests on one Wi-Fi. Reading stays with the general limiter.
 */
export const pollAnswerLimiter = env.DISABLE_RATE_LIMITS
  ? (_req: Request, _res: Response, next: NextFunction) => next()
  : rateLimit({
      windowMs: 15 * 60 * 1000,
      max: 60,
      standardHeaders: true,
      legacyHeaders: false,
      keyGenerator: (req) => req.user?.id ?? (req.ip ? ipKeyGenerator(req.ip) : 'anonymous'),
      skip: (req) => req.method === 'GET',
      message: {
        error: 'Zu viele Versuche. Bitte versuche es in einer Viertelstunde noch einmal.',
      },
    });
