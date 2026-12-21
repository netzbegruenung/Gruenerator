import { createHash } from 'node:crypto';

import { type RequestHandler } from 'express';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import helmet from 'helmet';

import { env } from '../../../config/env.js';

export const SITE_ROBOTS: 'index' | 'noindex' = 'noindex';

export function cspHash(text: string): string {
  return `'sha256-${createHash('sha256').update(text).digest('base64')}'`;
}

/** `frameAncestors` only for the draft preview, which the Grünerator itself embeds. */
export function siteCsp(
  styleHash: string,
  frameAncestors: readonly string[] = [],
  options: { chat?: 'app' | 'frame' } = {}
): string {
  const ancestors = frameAncestors.length > 0 ? frameAncestors.join(' ') : "'none'";
  // The chat app posts questions to its own address; no other page may fetch. A Website page
  // with the Chatbot frames that app from its own origin.
  const connect = options.chat === 'app' ? " connect-src 'self';" : '';
  const frames =
    options.chat === 'frame' ? "'self' https://www.instagram.com" : 'https://www.instagram.com';
  return `default-src 'none'; script-src 'self'; style-src 'self' ${styleHash}; img-src 'self' https://images.unsplash.com; font-src 'self'; frame-src ${frames};${connect} base-uri 'none'; form-action 'none'; frame-ancestors ${ancestors}`;
}

export const SITE_BARE_CSP =
  "default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

// The bare CSP is the baseline; a rendered page replaces it per response, because its style hash
// depends on the site's locale.
export const siteHelmet: RequestHandler = helmet({
  contentSecurityPolicy: {
    useDefaults: false,
    directives: {
      defaultSrc: ["'none'"],
      baseUri: ["'none'"],
      formAction: ["'none'"],
      frameAncestors: ["'none'"],
    },
  },
  crossOriginResourcePolicy: { policy: 'same-origin' },
  crossOriginEmbedderPolicy: false,
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
});

export function createSitesReadLimiter(max: number): RequestHandler {
  if (env.DISABLE_RATE_LIMITS) return (_req, _res, next) => next();
  return rateLimit({
    windowMs: 60 * 60 * 1000,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => (req.ip ? ipKeyGenerator(req.ip) : 'anonymous'),
    handler: (_req, res) => {
      res
        .status(429)
        .set({
          'Cache-Control': 'no-store',
          'Content-Security-Policy': SITE_BARE_CSP,
          'Content-Type': 'text/plain; charset=utf-8',
        })
        .send('Zu viele Anfragen. Bitte versuche es in einigen Minuten noch einmal.');
    },
  });
}
