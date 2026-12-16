/**
 * The preview of a Website as it looks right now: its current draft rendered by the same code
 * as the public page, on the Sites host (`/_site/vorschau/<token>`). The overview tile (web) and
 * the Website screen (app) show it instead of a colour swatch.
 *
 * It lives on the Sites host because that host already serves the page's stylesheet, fonts and
 * stock photos without a session; an app WebView or a cross-origin iframe could not send one.
 * Access is a signed token naming the site, minted into the list for whoever may read it, and
 * short-lived (`SITE_PREVIEW_TOKEN_TTL_MS`): a leaked link shows a draft for at most that long.
 * Signed with a key derived from `SESSION_SECRET` (pattern: `canvasRender/assetToken.ts`).
 */
import { createHmac, timingSafeEqual } from 'node:crypto';

import {
  buildSitePreviewSnapshot,
  siteDraftFromSite,
  siteDraftToSnapshotSource,
  type PublishedSiteSnapshot,
} from '@gruenerator/contracts';

import { env } from '../../config/env.js';
import { type UserSiteRow } from '../../database/schema/sites.js';
import { getPostgresInstance } from '../../database/services/PostgresService.js';
import { createLogger } from '../../utils/logger.js';

import { resolvePublishLocale } from './publishLocale.js';
import { readSiteDraft } from './siteDraftDoc.js';
import { toSite } from './siteMapper.js';

const log = createLogger('sitePreview');

/** Long enough for a list that stays open a while; the list mints a fresh one on each load. */
export const SITE_PREVIEW_TOKEN_TTL_MS = 2 * 60 * 60 * 1000;
const SKEW_MS = 30 * 1000;
const DERIVATION_LABEL = 'gruenerator:site-preview-token';

/** Path on the Sites host; `/_site/` keeps it out of the page limiter and off custom domains' pages. */
export const SITE_PREVIEW_PATH = '/_site/vorschau';

function getSecret(): string | null {
  const session = env.SESSION_SECRET;
  if (!session) return null;
  return createHmac('sha256', session).update(DERIVATION_LABEL).digest('base64url');
}

function sign(secret: string, payload: string): string {
  return createHmac('sha256', secret).update(payload).digest('base64url');
}

/** `<base64url(JSON)>.<sig>`; null without a configured secret. */
export function signSitePreviewToken(siteId: string, now = Date.now()): string | null {
  const secret = getSecret();
  if (!secret) return null;
  const payload = Buffer.from(
    JSON.stringify({ siteId, expiresAt: now + SITE_PREVIEW_TOKEN_TTL_MS })
  ).toString('base64url');
  return `${payload}.${sign(secret, payload)}`;
}

/** The site of a valid, unexpired token, else null. */
export function verifySitePreviewToken(token: string, now = Date.now()): string | null {
  const secret = getSecret();
  if (!secret) return null;
  const dot = token.indexOf('.');
  if (dot <= 0 || dot !== token.lastIndexOf('.')) return null;
  const payload = token.slice(0, dot);
  const a = Buffer.from(sign(secret, payload));
  const b = Buffer.from(token.slice(dot + 1));
  // Signature before parsing: unchecked bytes never reach JSON.parse.
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
  if (typeof parsed !== 'object' || parsed === null) return null;
  const { siteId, expiresAt } = parsed as Record<string, unknown>;
  if (typeof siteId !== 'string' || siteId.length === 0) return null;
  if (typeof expiresAt !== 'number' || !Number.isFinite(expiresAt) || expiresAt <= now) return null;
  if (expiresAt - now > SITE_PREVIEW_TOKEN_TTL_MS + SKEW_MS) return null;
  return siteId;
}

/** The preview address of a site on the Sites host, or null without host or secret. */
export function sitePreviewUrl(origin: string | null, siteId: string): string | null {
  if (!origin) return null;
  const token = signSitePreviewToken(siteId);
  return token ? `${origin}${SITE_PREVIEW_PATH}/${token}` : null;
}

export interface SitePreview {
  handle: string;
  snapshot: PublishedSiteSnapshot;
}

/**
 * The site of a token with its current draft as a snapshot, or null when the token or the site
 * is gone. Reads the draft without seeding its room (a GET must not write); with no room yet, or
 * with Hocuspocus down, it shows the row, which is what the draft would be seeded from.
 */
export async function loadSitePreview(token: string): Promise<SitePreview | null> {
  const siteId = verifySitePreviewToken(token);
  if (!siteId) return null;
  const rows = await getPostgresInstance().query<UserSiteRow>(
    'SELECT * FROM user_sites WHERE id = $1 AND deleted_at IS NULL',
    [siteId]
  );
  const row = rows[0];
  if (!row) return null;
  const site = toSite(row);
  let draft = siteDraftFromSite(site);
  try {
    draft = (await readSiteDraft(site.id)) ?? draft;
  } catch (error) {
    log.warn(
      `draft of ${site.id} unreadable, previewing the row: ${
        error instanceof Error ? error.message : String(error)
      }`
    );
  }
  const locale = await resolvePublishLocale({ groupId: row.group_id, creatorId: row.user_id });
  return {
    handle: site.subdomain,
    snapshot: buildSitePreviewSnapshot(siteDraftToSnapshotSource(draft, site.legal), locale),
  };
}
