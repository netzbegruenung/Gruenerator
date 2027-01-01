/**
 * Categories and tags of a Website's blog. They take effect at once (no draft): renaming or
 * deleting one changes every article page that shows it. A term is identified by its slug per
 * site and kind; writing an article by name reuses an existing term of the same slug.
 */
import {
  slugifyName,
  type SiteTerm,
  type SiteTermKind,
  type SiteTermRef,
} from '@gruenerator/contracts';

import { getPostgresInstance } from '../../../database/services/PostgresService.js';
import { isUniqueViolation } from '../../trash/ownedRowTrash.js';

import { type BlogResult, notFound, ok, siteAccess } from './blogResult.js';

import type { PoolClient } from 'pg';

interface TermRow {
  id: string;
  kind: SiteTermKind;
  slug: string;
  name: string;
  post_count: string;
}

const toTerm = (row: TermRow): SiteTerm => ({
  id: row.id,
  kind: row.kind,
  slug: row.slug,
  name: row.name,
  postCount: Number(row.post_count),
});

export async function listSiteTerms(
  userId: string,
  siteId: string
): Promise<BlogResult<SiteTerm[]>> {
  const access = await siteAccess(siteId, userId, 'viewer');
  if (!access.ok) return access;
  const rows = await getPostgresInstance().query<TermRow>(
    `SELECT t.id, t.kind, t.slug, t.name,
            (SELECT count(*) FROM site_post_terms pt
               JOIN site_posts p ON p.id = pt.post_id AND p.deleted_at IS NULL
              WHERE pt.term_id = t.id) AS post_count
       FROM site_terms t
      WHERE t.site_id = $1
      ORDER BY t.kind, lower(t.name)`,
    [siteId]
  );
  return ok(rows.map(toTerm));
}

/**
 * Sets the terms of one kind on an article by name, inside the caller's transaction: unknown
 * names become new terms, links of that kind not named are dropped.
 */
export async function setPostTerms(
  client: PoolClient,
  siteId: string,
  postId: string,
  kind: SiteTermKind,
  names: readonly string[]
): Promise<void> {
  const bySlug = new Map<string, string>();
  for (const name of names) {
    const slug = slugifyName(name, '');
    if (slug !== '' && !bySlug.has(slug)) bySlug.set(slug, name.trim());
  }
  await client.query(
    `DELETE FROM site_post_terms pt USING site_terms t
      WHERE pt.post_id = $1 AND pt.term_id = t.id AND t.kind = $2`,
    [postId, kind]
  );
  for (const [slug, name] of bySlug) {
    // The no-op update makes RETURNING give the id of an existing term, too.
    const { rows } = await client.query<{ id: string }>(
      `INSERT INTO site_terms (site_id, kind, slug, name) VALUES ($1, $2, $3, $4)
       ON CONFLICT (site_id, kind, slug) DO UPDATE SET name = site_terms.name
       RETURNING id`,
      [siteId, kind, slug, name]
    );
    await client.query(
      'INSERT INTO site_post_terms (post_id, term_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
      [postId, rows[0]!.id]
    );
  }
}

/** Terms of many articles, by article id, each list sorted by name. */
export async function termsOfPosts(
  postIds: readonly string[]
): Promise<Map<string, { categories: SiteTermRef[]; tags: SiteTermRef[] }>> {
  const out = new Map<string, { categories: SiteTermRef[]; tags: SiteTermRef[] }>();
  for (const id of postIds) out.set(id, { categories: [], tags: [] });
  if (postIds.length === 0) return out;
  const rows = await getPostgresInstance().query<{
    post_id: string;
    kind: SiteTermKind;
    slug: string;
    name: string;
  }>(
    `SELECT pt.post_id, t.kind, t.slug, t.name
       FROM site_post_terms pt JOIN site_terms t ON t.id = pt.term_id
      WHERE pt.post_id = ANY($1::uuid[])
      ORDER BY lower(t.name)`,
    [postIds]
  );
  for (const row of rows) {
    const entry = out.get(row.post_id);
    if (!entry) continue;
    (row.kind === 'category' ? entry.categories : entry.tags).push({
      slug: row.slug,
      name: row.name,
    });
  }
  return out;
}

const TAKEN = 'Diesen Namen gibt es schon';

export async function createSiteTerm(
  userId: string,
  siteId: string,
  kind: SiteTermKind,
  name: string
): Promise<BlogResult<SiteTerm>> {
  const access = await siteAccess(siteId, userId, 'editor');
  if (!access.ok) return access;
  try {
    const rows = await getPostgresInstance().transaction(async (client) => {
      const result = await client.query<TermRow>(
        `INSERT INTO site_terms (site_id, kind, slug, name) VALUES ($1, $2, $3, $4)
         RETURNING id, kind, slug, name, 0 AS post_count`,
        [siteId, kind, slugifyName(name, ''), name.trim()]
      );
      return result.rows;
    });
    return ok(toTerm(rows[0]!));
  } catch (error) {
    if (isUniqueViolation(error)) return { ok: false, reason: 'conflict', message: TAKEN };
    throw error;
  }
}

/** A new name keeps the address, so links to the archive page stay valid. */
export async function renameSiteTerm(
  userId: string,
  siteId: string,
  termId: string,
  name: string
): Promise<BlogResult<SiteTerm>> {
  const access = await siteAccess(siteId, userId, 'editor');
  if (!access.ok) return access;
  const rows = await getPostgresInstance().query<TermRow>(
    `UPDATE site_terms t SET name = $3 WHERE t.id = $2 AND t.site_id = $1
     RETURNING t.id, t.kind, t.slug, t.name,
       (SELECT count(*) FROM site_post_terms pt WHERE pt.term_id = t.id) AS post_count`,
    [siteId, termId, name.trim()]
  );
  return rows[0] ? ok(toTerm(rows[0])) : notFound('Kategorie oder Schlagwort nicht gefunden');
}

export async function deleteSiteTerm(
  userId: string,
  siteId: string,
  termId: string
): Promise<BlogResult<null>> {
  const access = await siteAccess(siteId, userId, 'editor');
  if (!access.ok) return access;
  const rows = await getPostgresInstance().query<{ id: string }>(
    'DELETE FROM site_terms WHERE id = $2 AND site_id = $1 RETURNING id',
    [siteId, termId]
  );
  return rows[0] ? ok(null) : notFound('Kategorie oder Schlagwort nicht gefunden');
}
