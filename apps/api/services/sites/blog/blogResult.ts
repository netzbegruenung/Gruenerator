/**
 * The outcome of a blog operation, shared by the REST router and the chat and MCP tools: every
 * door maps the same failures, so a refusal reads the same everywhere.
 */
import { type SiteRole } from '@gruenerator/contracts';

import { requireSiteRole } from '../siteAccess.js';

export type BlogFailure =
  | { ok: false; reason: 'not_found'; message: string }
  | { ok: false; reason: 'forbidden'; message: string }
  /** A stale `rev` (`SITE_POST_CHANGED`) or a taken address. */
  | { ok: false; reason: 'conflict'; message: string; code?: string }
  /** The article's document cannot be read right now. */
  | { ok: false; reason: 'unavailable'; message: string }
  | {
      ok: false;
      reason: 'invalid';
      message: string;
      issues?: { field: string; message: string }[];
    };

export type BlogResult<T> = { ok: true; value: T } | BlogFailure;

export const ok = <T>(value: T): BlogResult<T> => ({ ok: true, value });

export const notFound = (message = 'Artikel nicht gefunden'): BlogFailure => ({
  ok: false,
  reason: 'not_found',
  message,
});

const ROLE_MESSAGES: Record<SiteRole, string> = {
  viewer: 'Du hast keinen Zugriff auf diese Website',
  editor: 'Du darfst diese Website nur ansehen',
  admin: 'Veröffentlichen und Löschen dürfen nur Admins der Website',
};

/** The caller's role on the site, or why they may not act. */
export async function siteAccess(
  siteId: string,
  userId: string,
  min: SiteRole
): Promise<BlogResult<SiteRole>> {
  const access = await requireSiteRole(siteId, userId, min);
  if (access === 'not_found') return notFound('Website nicht gefunden');
  if (access === 'forbidden')
    return { ok: false, reason: 'forbidden', message: ROLE_MESSAGES[min] };
  return ok(access.role);
}
