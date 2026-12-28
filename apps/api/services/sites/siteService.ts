/**
 * Listing, creating and publishing sites for a person, without a request.
 *
 * The REST router (`routes/sites/sitesContractRouter.ts`), the chat tools and the MCP tools
 * call these, so a rule (quota, project admin, publish check) lives in one place. Results are
 * discriminated by `ok`; each door maps the codes to its own answer.
 */
import {
  buildSiteSnapshot,
  checkSiteHandle,
  DEFAULT_SITE_VARIANT,
  publishedSiteSnapshotSchema,
  siteDraftFromSite,
  siteDraftToRowColumns,
  siteDraftToSnapshotSource,
  SITE_HANDLE_MAX,
  SITE_HANDLE_MESSAGES,
  SITE_TITLE_MAX,
  showsArticles,
  SITES_PER_ACCOUNT_MAX,
  snapshotDiffers,
  updateUserSiteBodySchema,
  type CreateSiteBody,
  type Site,
  type SiteDraft,
  type SiteDraftStatus,
  type SiteListItem,
  type SitePublishIssue,
} from '@gruenerator/contracts';
import { sql } from 'drizzle-orm';

import { env } from '../../config/env.js';
import { getServerConfig } from '../../config/serverConfig.js';
import { siteOrigin } from '../../config/sitesOrigin.js';
import { type UserSiteRawRow, type UserSiteRow } from '../../database/schema/sites.js';
import { getDrizzleInstance } from '../../database/services/DrizzleService.js';
import { getPostgresInstance } from '../../database/services/PostgresService.js';
import { createLogger } from '../../utils/logger.js';
import { isUniqueViolation } from '../trash/ownedRowTrash.js';
import { isUserSitesEntitled } from '../user/sitesEntitlement.js';

import { resolvePublishLocale } from './publishLocale.js';
import { getSiteRoles, requireSiteRole } from './siteAccess.js';
import { readSiteDraft, siteRoom } from './siteDraftDoc.js';
import { toSite, toSiteListPreview } from './siteMapper.js';
import { sitePreviewUrl } from './sitePreview.js';
import { siteAccountLockKey, siteGroupLockKey } from './userSiteTrash.js';

const log = createLogger('siteService');
const db = getPostgresInstance();

/** Origin of the published sites (`grsites.de`), or null where none is configured. */
export function publicSiteOrigin(): string | null {
  return env.SITES_HOST ? siteOrigin(env.SITES_HOST, getServerConfig().port) : null;
}

/** Public address of a published site, or null without an origin. */
export function publicSiteUrl(subdomain: string): string | null {
  const origin = publicSiteOrigin();
  return origin ? `${origin}/${subdomain}` : null;
}

export const HANDLE_MESSAGES = SITE_HANDLE_MESSAGES;

/** Every site the person could touch (own, member, project, shared), with the resolved role. */
export async function listSitesFor(userId: string): Promise<SiteListItem[]> {
  // Candidates are every site the person could touch; the role itself comes from the one
  // resolver, so a stale creator or a removed member drops out.
  const rows = await db.query<UserSiteRow & { group_name: string | null; has_posts: boolean }>(
    `SELECT us.*, g.name AS group_name,
            EXISTS (SELECT 1 FROM site_posts sp
                     WHERE sp.site_id = us.id AND sp.status = 'published'
                       AND sp.deleted_at IS NULL) AS has_posts
       FROM user_sites us
       LEFT JOIN groups g ON g.id = us.group_id AND g.deleted_at IS NULL
      WHERE us.deleted_at IS NULL AND (
            us.user_id = $1
         OR EXISTS (SELECT 1 FROM site_members sm
                     WHERE sm.site_id = us.id AND sm.user_id = $1)
         OR us.group_id IN (SELECT gm.group_id FROM group_memberships gm
                             WHERE gm.user_id = $1 AND gm.is_active = TRUE)
         OR EXISTS (SELECT 1 FROM group_content_shares gcs
                     INNER JOIN group_memberships gm
                             ON gm.group_id = gcs.group_id AND gm.user_id = $1
                            AND gm.is_active = TRUE
                     WHERE gcs.content_type = 'user_sites' AND gcs.content_id = us.id::text
                       AND gcs.group_id IS NOT NULL))
      ORDER BY us.updated_at DESC, us.id`,
    [userId]
  );
  const roles = await getSiteRoles(
    rows.map((row) => row.id),
    userId
  );
  const origin = publicSiteOrigin();
  const sites: SiteListItem[] = [];
  rows.forEach((row) => {
    const role = roles.get(row.id);
    if (!role) return;
    const site = toSite(row);
    const previewUrl = sitePreviewUrl(origin, site.id);
    sites.push({
      id: site.id,
      subdomain: site.subdomain,
      site_title: site.site_title,
      is_published: site.is_published,
      last_published: site.last_published,
      moderation: site.moderation,
      updated_at: site.updated_at,
      profile_image: site.profile_image,
      theme: site.theme,
      preview: toSiteListPreview(site),
      role,
      group: row.group_id && row.group_name ? { id: row.group_id, name: row.group_name } : null,
      is_creator: row.user_id === userId,
      has_posts: row.has_posts,
      ...(previewUrl ? { preview_url: previewUrl } : {}),
    });
  });
  return sites;
}

export type CreateSiteResult =
  | { ok: true; site: Site }
  | {
      ok: false;
      code: 'invalid_handle' | 'taken' | 'not_entitled' | 'forbidden' | 'limit';
      message: string;
    };

const NOT_ENTITLED_MESSAGE = 'Sites ist für dein Konto nicht freigeschaltet';

type SqlExecutor = Pick<ReturnType<typeof getDrizzleInstance>, 'execute'>;
type CreateFailure = Extract<CreateSiteResult, { ok: false }>;

/**
 * Project rights and the quota. Inside the create transaction it runs under the lock (`lock`),
 * which makes count and insert one step; the pre-check runs it without.
 */
async function createBlocker(
  db: SqlExecutor,
  userId: string,
  groupId: string | null,
  lock: boolean
): Promise<'forbidden' | 'limit' | null> {
  let live;
  if (groupId) {
    // Live, non-system, non-archived project and an active admin; anything else is 403.
    const admin = await db.execute(
      sql`SELECT 1 FROM group_memberships gm
          INNER JOIN groups g ON g.id = gm.group_id
          WHERE gm.group_id = ${groupId} AND gm.user_id = ${userId}
            AND gm.role = 'admin' AND gm.is_active = TRUE
            AND g.deleted_at IS NULL AND g.is_system = FALSE AND g.archived_at IS NULL`
    );
    if (admin.rows.length === 0) return 'forbidden';
    if (lock) {
      await db.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${siteGroupLockKey(groupId)}))`);
    }
    live = await db.execute<{ n: number }>(
      sql`SELECT count(*)::int AS n FROM user_sites
          WHERE group_id = ${groupId} AND deleted_at IS NULL`
    );
  } else {
    if (lock) {
      await db.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${siteAccountLockKey(userId)}))`);
    }
    live = await db.execute<{ n: number }>(
      sql`SELECT count(*)::int AS n FROM user_sites
          WHERE user_id = ${userId} AND group_id IS NULL AND deleted_at IS NULL`
    );
  }
  return Number(live.rows[0]?.n ?? 0) >= SITES_PER_ACCOUNT_MAX ? 'limit' : null;
}

function blockedResult(blocker: 'forbidden' | 'limit', groupId: string | null): CreateFailure {
  if (blocker === 'forbidden') {
    return {
      ok: false,
      code: 'forbidden',
      message: 'Nur Projekt-Admins können Websites für ein Projekt anlegen',
    };
  }
  return {
    ok: false,
    code: 'limit',
    message: groupId
      ? `Dieses Projekt hat bereits ${SITES_PER_ACCOUNT_MAX} Websites.`
      : `Du hast bereits ${SITES_PER_ACCOUNT_MAX} Websites.`,
  };
}

const TAKEN: CreateFailure = {
  ok: false,
  code: 'taken',
  message: SITE_HANDLE_MESSAGES.taken,
};

/**
 * Everything `createSiteFor` would refuse, asked before work that costs (the AI generation of
 * `site_anlegen`). Not binding: the create transaction checks again under its lock.
 */
export async function precheckSiteCreate(
  userId: string,
  input: { subdomain: string; group_id?: string | null }
): Promise<CreateFailure | null> {
  const groupId = input.group_id ?? null;
  const handle = checkSiteHandle(input.subdomain);
  if (!handle.ok) {
    return { ok: false, code: 'invalid_handle', message: HANDLE_MESSAGES[handle.reason] };
  }
  if (groupId && !(await isUserSitesEntitled(userId))) {
    return { ok: false, code: 'not_entitled', message: NOT_ENTITLED_MESSAGE };
  }
  const db = getDrizzleInstance();
  const blocker = await createBlocker(db, userId, groupId, false);
  if (blocker) return blockedResult(blocker, groupId);
  const taken = await db.execute(
    sql`SELECT 1 FROM user_sites WHERE subdomain = ${handle.handle} AND deleted_at IS NULL`
  );
  return taken.rows.length > 0 ? TAKEN : null;
}

export async function createSiteFor(
  userId: string,
  body: CreateSiteBody
): Promise<CreateSiteResult> {
  const {
    subdomain,
    site_title,
    tagline,
    theme = DEFAULT_SITE_VARIANT,
    contact_email,
    contact_phone,
    social_links,
    profile_image,
    background_image,
    sections,
    legal,
    group_id = null,
  } = body;

  const handle = checkSiteHandle(subdomain);
  if (!handle.ok) {
    return { ok: false, code: 'invalid_handle', message: HANDLE_MESSAGES[handle.reason] };
  }

  // The route gate (`requireSitesAccess`) covers the person on REST; a project site asks again
  // here, so the rule survives a change of the mount.
  if (group_id && !(await isUserSitesEntitled(userId))) {
    return { ok: false, code: 'not_entitled', message: NOT_ENTITLED_MESSAGE };
  }

  let row;
  try {
    // Drizzle, not `db.query`: PostgresService strips the pg code and constraint. The lock
    // (per account, or per project) makes count and insert one step, so a double submit
    // cannot pass the limit twice.
    row = await getDrizzleInstance().transaction(async (tx) => {
      const blocker = await createBlocker(tx, userId, group_id, true);
      if (blocker) return blocker;
      const result = await tx.execute<UserSiteRawRow>(
        sql`INSERT INTO user_sites (
            user_id, group_id, subdomain, site_title, tagline, theme, is_published,
            contact_email, contact_phone, social_links, profile_image, background_image,
            sections, legal
          )
          VALUES (
            ${userId}, ${group_id}, ${handle.handle}, ${site_title}, ${tagline ?? null}, ${theme}, false,
            ${contact_email ?? null}, ${contact_phone ?? null},
            ${social_links ? JSON.stringify(social_links) : null}, ${profile_image ?? null},
            ${background_image ?? null}, ${sections ? JSON.stringify(sections) : null},
            ${legal ? JSON.stringify(legal) : null}
          )
          RETURNING *`
      );
      const created = result.rows[0];
      // A personal site gets its creator as admin member; a project site's admins are the
      // project's own, so it gets no member row.
      if (created && !group_id) {
        await tx.execute(
          sql`INSERT INTO site_members (site_id, user_id, role, added_by)
              VALUES (${created.id}, ${userId}, 'admin', ${userId})`
        );
      }
      return created;
    });
  } catch (error: unknown) {
    if (isUniqueViolation(error)) return TAKEN;
    throw error;
  }

  if (row === 'forbidden' || row === 'limit') return blockedResult(row, group_id);
  if (!row) throw new Error('site insert returned no row');
  return { ok: true, site: toSite(row) };
}

export type DuplicateSiteResult =
  CreateSiteResult | { ok: false; code: 'not_found' | 'draft_unreadable'; message: string };

const COPY_SUFFIX = 'kopie';

/** `<handle>-kopie`, then `-kopie-2` … within the handle limit; reserved names drop out. */
function copyHandleCandidates(handle: string): string[] {
  const out: string[] = [];
  for (let n = 1; n <= 20; n++) {
    const tail = n === 1 ? `-${COPY_SUFFIX}` : `-${COPY_SUFFIX}-${n}`;
    const base = handle.slice(0, SITE_HANDLE_MAX - tail.length).replace(/-+$/, '');
    const checked = checkSiteHandle(`${base}${tail}`);
    if (checked.ok) out.push(checked.handle);
  }
  return out;
}

/**
 * Copies a site as a new, unpublished one: the current draft (all pages and blocks), the legal
 * notice and the background, in the same project, under a free `<handle>-kopie` address and the
 * title "<title> (Kopie)". Blog articles, members and a custom domain stay with the original.
 * Admin of the source; the quota and the project rights are `createSiteFor`'s.
 */
export async function duplicateSiteFor(
  userId: string,
  siteId: string
): Promise<DuplicateSiteResult> {
  const access = await requireSiteRole(siteId, userId, 'admin');
  if (typeof access === 'string') {
    return {
      ok: false,
      code: access,
      message:
        access === 'forbidden'
          ? 'Nur Admins können eine Website duplizieren'
          : 'Website nicht gefunden',
    };
  }
  const rows = await db.query<UserSiteRow>(
    'SELECT * FROM user_sites WHERE id = $1 AND deleted_at IS NULL',
    [siteId]
  );
  const source = rows?.[0];
  if (!source) return { ok: false, code: 'not_found', message: 'Website nicht gefunden' };
  const site = toSite(source);

  let draft: SiteDraft;
  try {
    draft = (await readSiteDraft(site.id)) ?? siteDraftFromSite(site);
  } catch (error) {
    log.error(`Reading the draft of ${siteRoom(site.id)} for a copy failed:`, error);
    return {
      ok: false,
      code: 'draft_unreadable',
      message: 'Der Entwurf konnte nicht gelesen werden',
    };
  }

  const candidates = copyHandleCandidates(site.subdomain);
  const taken = await db.query<{ subdomain: string }>(
    'SELECT subdomain FROM user_sites WHERE subdomain = ANY($1) AND deleted_at IS NULL',
    [candidates]
  );
  const used = new Set((taken ?? []).map((row) => row.subdomain));
  const handle = candidates.find((candidate) => !used.has(candidate));
  if (!handle) return TAKEN;

  const columns = siteDraftToRowColumns(draft);
  const suffix = ' (Kopie)';
  return createSiteFor(userId, {
    ...columns,
    subdomain: handle,
    site_title: `${columns.site_title.slice(0, SITE_TITLE_MAX - suffix.length)}${suffix}`,
    ...(site.background_image ? { background_image: site.background_image } : {}),
    ...(site.legal ? { legal: site.legal } : {}),
    ...(access.groupId ? { group_id: access.groupId } : {}),
  });
}

const PUBLISH_ROW_COLUMNS = updateUserSiteBodySchema
  .pick({
    site_title: true,
    tagline: true,
    profile_image: true,
    theme: true,
    contact_email: true,
    contact_phone: true,
    social_links: true,
    sections: true,
  })
  .required();

/**
 * What publishing the draft would give now: the snapshot plus the row columns, or the
 * issues with their paths. `draft` comes from the Y.Doc, or from the row while unseeded.
 */
export async function checkSitePublish(
  site: Site,
  draft: SiteDraft,
  /** `userId` is the person publishing or reading, who must be allowed to use an article source. */
  owner: { groupId: string | null; creatorId: string | null; userId: string }
) {
  const built = buildSiteSnapshot(
    siteDraftToSnapshotSource(draft, site.legal),
    await resolvePublishLocale({ groupId: owner.groupId, creatorId: owner.creatorId })
  );
  if (!built.ok) return { ok: false as const, issues: built.issues };
  // The row gets only the fixed shape and bounds a PUT would accept: no extra keys a
  // client wrote into the Y.Doc, no unbounded values.
  const parsedColumns = PUBLISH_ROW_COLUMNS.safeParse(siteDraftToRowColumns(draft));
  if (!parsedColumns.success) {
    return {
      ok: false as const,
      issues: parsedColumns.error.issues.map((issue): SitePublishIssue => ({
        path: issue.path.join('.'),
        message: issue.message,
      })),
    };
  }
  const { format } = built.snapshot.sections;
  // Asked only while the page shows articles: the editor offers the source only then, and both
  // the design and `live` reach the public page through another publish. No role and no such
  // site read the same.
  if (
    showsArticles(format) &&
    format.postsFrom &&
    typeof (await requireSiteRole(format.postsFrom, owner.userId, 'editor')) === 'string'
  ) {
    return {
      ok: false as const,
      issues: [
        {
          path: 'sections.format.postsFrom',
          message:
            'Du kannst die Artikel dieser Website nicht verwenden. Wähle unter „Artikel aus“ eine andere.',
        },
      ] satisfies SitePublishIssue[],
    };
  }
  return { ok: true as const, snapshot: built.snapshot, columns: parsedColumns.data };
}

/** Open changes and page count of the current draft. Throws when Hocuspocus fails. */
export async function readSiteDraftStatus(row: UserSiteRow): Promise<SiteDraftStatus> {
  const site = toSite(row);
  const draft = (await readSiteDraft(row.id)) ?? siteDraftFromSite(site);
  const published = publishedSiteSnapshotSchema.safeParse(row.published_snapshot);
  return {
    has_changes:
      row.is_published === true &&
      (!published.success ||
        snapshotDiffers(siteDraftToSnapshotSource(draft, site.legal), published.data)),
    page_count: draft.pages.length,
  };
}

export type PublishSiteResult =
  | { ok: true; site: Site }
  | { ok: false; code: 'not_found' | 'forbidden' | 'draft_unreadable' }
  | { ok: false; code: 'not_ready'; issues: SitePublishIssue[] };

/** Publishes the current draft (`publish: true`) or takes the site offline. Admin only. */
export async function publishSiteFor(
  userId: string,
  siteId: string,
  publish: boolean
): Promise<PublishSiteResult> {
  const access = await requireSiteRole(siteId, userId, 'admin');
  if (typeof access === 'string') return { ok: false, code: access };

  let result: UserSiteRow[] | null;
  if (publish) {
    const current = await db.query<UserSiteRow>(
      'SELECT * FROM user_sites WHERE id = $1 AND deleted_at IS NULL',
      [siteId]
    );
    const owned = current?.[0];
    if (!owned) return { ok: false, code: 'not_found' };
    let yjsDraft: SiteDraft | null;
    try {
      yjsDraft = await readSiteDraft(owned.id);
    } catch (error) {
      log.error(`Reading the draft of ${siteRoom(owned.id)} for publish failed:`, error);
      return { ok: false, code: 'draft_unreadable' };
    }
    const site = toSite(owned);
    const draft = yjsDraft ?? siteDraftFromSite(site);
    const checked = await checkSitePublish(site, draft, {
      groupId: access.groupId,
      creatorId: access.creatorId,
      userId,
    });
    if (!checked.ok) return { ok: false, code: 'not_ready', issues: checked.issues };
    const { columns, snapshot } = checked;
    result = await db.query<UserSiteRow>(
      `UPDATE user_sites
       SET site_title = $1, tagline = $2, profile_image = $3, theme = $4,
           contact_email = $5, contact_phone = $6, social_links = $7, sections = $8,
           published_snapshot = $9, is_published = true, last_published = CURRENT_TIMESTAMP
       WHERE id = $10 AND deleted_at IS NULL
       RETURNING *`,
      [
        columns.site_title,
        columns.tagline,
        columns.profile_image,
        columns.theme,
        columns.contact_email,
        columns.contact_phone,
        JSON.stringify(columns.social_links),
        JSON.stringify(columns.sections),
        JSON.stringify(snapshot),
        siteId,
      ]
    );
  } else {
    result = await db.query<UserSiteRow>(
      `UPDATE user_sites
       SET is_published = false, published_snapshot = NULL
       WHERE id = $1 AND deleted_at IS NULL
       RETURNING *`,
      [siteId]
    );
  }

  const row = result?.[0];
  if (!row) return { ok: false, code: 'not_found' };
  // Its Chatbot reads the new state in (or drops it), without holding up the answer.
  void import('./chatbot/botSources.js')
    .then(({ syncSiteChatbotSources }) => syncSiteChatbotSources(siteId))
    .catch((err: unknown) => log.error(`Chatbot sources of ${siteId} not synced:`, err));
  if (publish) {
    void import('./languages/languageVersions.js')
      .then(({ refreshSiteTranslations }) => refreshSiteTranslations(siteId, userId))
      .catch((err: unknown) => log.error(`Translations of ${siteId} not refreshed:`, err));
  }
  return { ok: true, site: toSite(row) };
}
