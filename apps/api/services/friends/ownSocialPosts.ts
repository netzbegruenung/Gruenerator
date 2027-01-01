/**
 * Eigene Posts einer Person aus dem Daten-Export einer Plattform (zuerst
 * Instagram). Der Browser liest den Export und schickt nur Posts, Reels,
 * Stories und die Kennzahlen-Dateien in Paketen (`SOCIAL_IMPORT_BATCH`).
 *
 * Ein Post ist über `post_key` (Art plus Dateiname des ersten Mediums) über
 * Exporte hinweg derselbe: ein zweiter Import ergänzt, was neu ist, und
 * aktualisiert die Bildunterschrift. Kennzahlen ersetzt ein neuer Import
 * ganz, sie sind Summen über ein Zeitfenster, keine Historie.
 *
 * Gelesen wird chronologisch für `social_posts_lesen` mit `eigene: true`.
 */
import {
  type SocialImportBody,
  type SocialImportKind,
  type SocialImportPlatform,
  type SocialImportStatus,
} from '@gruenerator/contracts';

import { type UserSocialInsightRow } from '../../database/schema/friends.js';
import { getPostgresInstance } from '../../database/services/PostgresService.js';

type Db = ReturnType<typeof getPostgresInstance>;

interface StatusRow {
  posts: string | number;
  oldest: Date | null;
  newest: Date | null;
  imported_at: Date | null;
}

const iso = (d: Date | null): string | null => (d ? new Date(d).toISOString() : null);

export async function readSocialImportStatus(
  userId: string,
  platform: SocialImportPlatform,
  db: Db = getPostgresInstance()
): Promise<SocialImportStatus> {
  const [row] = (await db.query(
    `SELECT COUNT(*) AS posts, MIN(published_at) AS oldest, MAX(published_at) AS newest,
            MAX(imported_at) AS imported_at
     FROM user_social_posts WHERE user_id = $1 AND platform = $2`,
    [userId, platform]
  )) as unknown as StatusRow[];
  return {
    platform,
    posts: Number(row?.posts ?? 0),
    oldest: iso(row?.oldest ?? null),
    newest: iso(row?.newest ?? null),
    importedAt: iso(row?.imported_at ?? null),
  };
}

/** Ein Paket eines Exports. Kennzahlen, wenn mitgeschickt, ersetzen die gespeicherten. */
export async function importSocialPosts(
  userId: string,
  platform: SocialImportPlatform,
  body: SocialImportBody
): Promise<SocialImportStatus> {
  const db = getPostgresInstance();
  await db.transaction(async (client) => {
    if (body.posts.length > 0) {
      await client.query(
        `INSERT INTO user_social_posts
           (user_id, platform, post_key, kind, caption, media_count, published_at, imported_at)
         SELECT $1, $2, p.post_key, p.kind, p.caption, p.media_count, p.published_at, NOW()
         FROM UNNEST($3::text[], $4::text[], $5::text[], $6::smallint[], $7::timestamptz[])
           AS p(post_key, kind, caption, media_count, published_at)
         ON CONFLICT (user_id, platform, post_key) DO UPDATE SET
           kind = EXCLUDED.kind, caption = EXCLUDED.caption,
           media_count = EXCLUDED.media_count, published_at = EXCLUDED.published_at,
           imported_at = NOW()`,
        [
          userId,
          platform,
          body.posts.map((p) => p.key),
          body.posts.map((p) => p.kind),
          body.posts.map((p) => p.caption),
          body.posts.map((p) => p.mediaCount),
          body.posts.map((p) => p.publishedAt),
        ]
      );
    }
    if (body.insights) {
      await client.query(`DELETE FROM user_social_insights WHERE user_id = $1 AND platform = $2`, [
        userId,
        platform,
      ]);
      for (const insight of body.insights) {
        await client.query(
          `INSERT INTO user_social_insights (user_id, platform, file, entries, imported_at)
           VALUES ($1, $2, $3, $4::jsonb, NOW())
           ON CONFLICT (user_id, platform, file) DO UPDATE SET
             entries = EXCLUDED.entries, imported_at = NOW()`,
          [userId, platform, insight.file, JSON.stringify(insight.entries)]
        );
      }
    }
  });
  return readSocialImportStatus(userId, platform, db);
}

export async function deleteSocialImport(
  userId: string,
  platform: SocialImportPlatform
): Promise<SocialImportStatus> {
  const db = getPostgresInstance();
  await db.transaction(async (client) => {
    await client.query(`DELETE FROM user_social_posts WHERE user_id = $1 AND platform = $2`, [
      userId,
      platform,
    ]);
    await client.query(`DELETE FROM user_social_insights WHERE user_id = $1 AND platform = $2`, [
      userId,
      platform,
    ]);
  });
  return readSocialImportStatus(userId, platform, db);
}

export interface OwnSocialPost {
  platform: SocialImportPlatform;
  kind: SocialImportKind;
  caption: string;
  mediaCount: number;
  publishedAt: string;
}

export interface OwnSocialPostQuery {
  /** Inclusive lower bound; `null` = from the first imported post. */
  since: string | null;
  /** Exclusive upper bound. */
  until: string | null;
  limit: number;
}

interface PostRow {
  platform: SocialImportPlatform;
  kind: SocialImportKind;
  caption: string;
  media_count: number;
  published_at: Date;
}

/** Neueste zuerst. */
export async function readOwnSocialPosts(
  userId: string,
  q: OwnSocialPostQuery
): Promise<OwnSocialPost[]> {
  const rows = (await getPostgresInstance().query(
    `SELECT platform, kind, caption, media_count, published_at
     FROM user_social_posts
     WHERE user_id = $1
       AND ($2::timestamptz IS NULL OR published_at >= $2::timestamptz)
       AND ($3::timestamptz IS NULL OR published_at < $3::timestamptz)
     ORDER BY published_at DESC
     LIMIT $4`,
    [userId, q.since, q.until, q.limit]
  )) as unknown as PostRow[];
  return rows.map((r) => ({
    platform: r.platform,
    kind: r.kind,
    caption: r.caption,
    mediaCount: r.media_count,
    publishedAt: new Date(r.published_at).toISOString(),
  }));
}

export interface OwnSocialOverview {
  total: number;
  oldest: string | null;
  newest: string | null;
  byKind: Partial<Record<SocialImportKind, number>>;
  /** Posts je Monat (JJJJ-MM) der letzten zwölf Monate mit Posts, neueste zuerst. */
  byMonth: { month: string; count: number }[];
  insights: Pick<UserSocialInsightRow, 'file' | 'entries'>[];
}

/** Der Überblick über alles Importierte: Umfang, Rhythmus, Kennzahlen. `null` = nichts importiert. */
export async function readOwnSocialOverview(userId: string): Promise<OwnSocialOverview | null> {
  const db = getPostgresInstance();
  const [kinds, months, insights] = await Promise.all([
    db.query(
      `SELECT kind, COUNT(*) AS n, MIN(published_at) AS oldest, MAX(published_at) AS newest
       FROM user_social_posts WHERE user_id = $1 GROUP BY kind`,
      [userId]
    ) as unknown as Promise<{ kind: SocialImportKind; n: string; oldest: Date; newest: Date }[]>,
    db.query(
      `SELECT to_char(published_at AT TIME ZONE 'Europe/Berlin', 'YYYY-MM') AS month,
              COUNT(*) AS n
       FROM user_social_posts WHERE user_id = $1
       GROUP BY 1 ORDER BY 1 DESC LIMIT 12`,
      [userId]
    ) as unknown as Promise<{ month: string; n: string }[]>,
    db.query(`SELECT file, entries FROM user_social_insights WHERE user_id = $1 ORDER BY file`, [
      userId,
    ]) as unknown as Promise<Pick<UserSocialInsightRow, 'file' | 'entries'>[]>,
  ]);
  if (kinds.length === 0 && insights.length === 0) return null;
  const byKind: OwnSocialOverview['byKind'] = {};
  let total = 0;
  let oldest: Date | null = null;
  let newest: Date | null = null;
  for (const k of kinds) {
    byKind[k.kind] = Number(k.n);
    total += Number(k.n);
    if (!oldest || k.oldest < oldest) oldest = k.oldest;
    if (!newest || k.newest > newest) newest = k.newest;
  }
  return {
    total,
    oldest: iso(oldest),
    newest: iso(newest),
    byKind,
    byMonth: months.map((m) => ({ month: m.month, count: Number(m.n) })),
    insights,
  };
}
