/**
 * `GET /api/calendar/feed/<token>.ics`, without a login. The token is a secret:
 * it is matched from the path by hand (a decoding error would put it into the
 * error log) and nothing thrown here leaves this handler.
 */
import { readFeed } from '../../services/calendar/ics/calendarFeed.js';
import { createLogger } from '../../utils/logger.js';

import type { NextFunction, Request, Response } from 'express';

const log = createLogger('calendarFeed');
const FILE = /^\/([A-Za-z0-9_-]{43})\.ics$/;

export async function calendarFeedRouter(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  // The bare path is the signed-in management of the link.
  if (req.path === '/') {
    next();
    return;
  }
  res.setHeader('Cache-Control', 'private, no-cache');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  const token = req.method === 'GET' || req.method === 'HEAD' ? FILE.exec(req.path)?.[1] : null;
  try {
    const result = token ? await readFeed(token) : null;
    if (result && 'ics' in result) {
      res.type('text/calendar; charset=utf-8').send(result.ics);
      return;
    }
    res.sendStatus(result?.status ?? 404);
  } catch (error) {
    log.warn('calendar feed failed', { error: (error as Error).message });
    res.sendStatus(503);
  }
}
