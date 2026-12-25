/**
 * The secret behind a guest's answer. It lives in an httpOnly cookie that the
 * browser only sends to this one poll; the database holds its hash.
 */
import { env } from '../../config/env.js';

import type { Request, Response } from 'express';

const NAME = 'gruenerator_poll_answer';
const MAX_AGE_MS = 365 * 24 * 60 * 60 * 1000;

export function readGuestSecret(req: Request): string | null {
  const match = new RegExp(`(?:^|;\\s*)${NAME}=([a-f0-9]{64})(?:;|$)`).exec(
    req.headers.cookie ?? ''
  );
  return match?.[1] ?? null;
}

const options = (token: string) => ({
  httpOnly: true,
  secure: env.NODE_ENV === 'production',
  sameSite: 'lax' as const,
  path: `/api/schedule-polls/shared/${token}`,
});

export function setGuestSecret(res: Response, token: string, secret: string): void {
  res.cookie(NAME, secret, { ...options(token), maxAge: MAX_AGE_MS });
}

export function clearGuestSecret(res: Response, token: string): void {
  res.clearCookie(NAME, options(token));
}
