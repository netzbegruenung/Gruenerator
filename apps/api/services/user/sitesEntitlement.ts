/**
 * Who may use Sites, the candidate-site builder: whoever „Next“ lets in
 * (`hasEarlyAccess`, stage per country under `/admin/next`).
 *
 * `profiles.sites_enabled` is a different flag: an older, self-service switch
 * that defaults to `true` and therefore cannot express an unlock.
 */

import { type RequestHandler } from 'express';

import { hasEarlyAccess } from '../earlyAccess/earlyAccess.js';

export const isUserSitesEntitled = (userId: string): Promise<boolean> =>
  hasEarlyAccess(userId, 'sites');

/** `requireEarlyAccess('sites')` with the error body the Sites contract promises. */
export const requireSitesAccess: RequestHandler = async (req, res, next) => {
  const userId = (req as { user?: { id?: string } }).user?.id;
  if (!userId) {
    res.status(401).json({ error: 'Nicht authentifiziert' });
    return;
  }
  try {
    if (!(await isUserSitesEntitled(userId))) {
      res.status(403).json({ error: 'Sites ist für dein Konto nicht freigeschaltet' });
      return;
    }
  } catch (error) {
    next(error);
    return;
  }
  next();
};
