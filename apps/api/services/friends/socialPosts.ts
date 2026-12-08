/**
 * Posts der Grünen aus `social_media_examples`, chronologisch statt semantisch.
 *
 * Die semantische Suche bleibt `gruenerator_examples_search`; hier geht es um
 * „was kam diese Woche" und „was kam heute vor einem Jahr". Gefiltert wird mit
 * einem Datumsbereich auf `published_at`, sortiert von Qdrant (`order_by`), damit
 * die neuesten Posts auch dann kommen, wenn der Bereich tausende Punkte trifft.
 * `order_by` setzt den datetime-Index voraus; auf einer Sammlung, deren Index
 * der Schema-Abgleich noch nicht angelegt hat, antwortet Qdrant mit 400 (#3190).
 * Dann liest der Aufruf bis `SCROLL_CAP` Punkte und sortiert selbst — bei mehr
 * Treffern können dort die neuesten fehlen, deshalb die Warnung im Log.
 *
 * Punkte ohne `published_at` (geschrieben vor dem Datumsfeld) fallen durch den
 * Bereichsfilter. Das ist gewollt: ein Post ohne Datum kann weder „neu" noch
 * „vor einem Jahr" sein.
 */
import { z } from 'zod';

import { getQdrantInstance } from '../../database/services/QdrantService/index.js';
import { createLogger } from '../../utils/logger.js';

export const SOCIAL_COLLECTION = 'social_media_examples';

const log = createLogger('friends:social-posts');

/** Ausweichweg ohne Index: größte Zahl Punkte, die ein Aufruf liest, bevor er sortiert. */
const SCROLL_CAP = 1000;
const PAGE = 250;

/** Qdrant 400 „No range index for `order_by` key" — der Schema-Abgleich lief hier noch nicht. */
export function isMissingRangeIndex(error: unknown): boolean {
  const text = JSON.stringify((error as { data?: unknown })?.data ?? null) + String(error);
  return /no range index/i.test(text);
}

const payloadSchema = z.object({
  example_id: z.string(),
  platform: z.enum(['instagram', 'facebook']),
  content: z.string(),
  published_at: z.string(),
  url: z.string().optional(),
  source_account: z.string().optional(),
  account_kind: z.string().optional(),
  country: z.enum(['DE', 'AT']).optional(),
  landesverband: z.string().optional(),
});

export interface SocialPost {
  url: string;
  platform: 'instagram' | 'facebook';
  account: string | null;
  accountKind: string | null;
  country: 'DE' | 'AT' | null;
  landesverband: string | null;
  publishedAt: string;
  text: string;
}

export interface SocialPostQuery {
  /** Inclusive lower bound, ISO date or date-time. */
  since: string;
  /** Exclusive upper bound, ISO date or date-time. */
  until?: string | null;
  platform?: 'instagram' | 'facebook' | null;
  account?: string | null;
  landesverband?: string | null;
  country?: 'DE' | 'AT' | null;
  limit: number;
}

type Condition = Record<string, unknown>;

export function buildSocialPostFilter(q: SocialPostQuery): { must: Condition[] } {
  const range: Record<string, string> = { gte: q.since };
  if (q.until) range.lt = q.until;
  const must: Condition[] = [{ key: 'published_at', range }];
  if (q.platform) must.push({ key: 'platform', match: { value: q.platform } });
  if (q.account) must.push({ key: 'source_account', match: { value: q.account } });
  if (q.landesverband) must.push({ key: 'landesverband', match: { value: q.landesverband } });
  if (q.country) must.push({ key: 'country', match: { value: q.country } });
  return { must };
}

/** Payload → post; drops points that do not carry the fields we promise. */
export function toSocialPost(payload: unknown): SocialPost | null {
  const parsed = payloadSchema.safeParse(payload);
  if (!parsed.success) return null;
  const p = parsed.data;
  if (Number.isNaN(Date.parse(p.published_at))) return null;
  return {
    url: p.url ?? p.example_id,
    platform: p.platform,
    account: p.source_account ?? null,
    accountKind: p.account_kind ?? null,
    country: p.country ?? null,
    landesverband: p.landesverband ?? null,
    publishedAt: p.published_at,
    text: p.content,
  };
}

/** Newest first. Throws when the content store is unreachable — callers must not show that as "nothing posted". */
export async function readSocialPosts(q: SocialPostQuery): Promise<SocialPost[]> {
  const qdrant = getQdrantInstance();
  await qdrant.init();
  const client = qdrant.readClient(SOCIAL_COLLECTION);
  const filter = buildSocialPostFilter(q);

  try {
    const page = await client.scroll(SOCIAL_COLLECTION, {
      filter,
      limit: q.limit,
      with_payload: true,
      with_vector: false,
      order_by: { key: 'published_at', direction: 'desc' },
    });
    return page.points.map((p) => toSocialPost(p.payload)).filter((p) => p !== null);
  } catch (error) {
    if (!isMissingRangeIndex(error)) throw error;
    log.warn(`${SOCIAL_COLLECTION} has no datetime index on published_at — scanning instead`);
  }

  const posts: SocialPost[] = [];
  let offset: string | number | null | undefined = undefined;
  let read = 0;
  do {
    const page = await client.scroll(SOCIAL_COLLECTION, {
      filter,
      limit: PAGE,
      with_payload: true,
      with_vector: false,
      ...(offset != null && { offset }),
    });
    for (const point of page.points) {
      const post = toSocialPost(point.payload);
      if (post) posts.push(post);
    }
    read += page.points.length;
    offset = page.next_page_offset as string | number | null | undefined;
  } while (offset != null && read < SCROLL_CAP);

  posts.sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
  return posts.slice(0, q.limit);
}

/** The window "this day one year ago", ±1 day, as ISO dates (Europe/Berlin day given). */
export function anniversaryWindow(day: string): { since: string; until: string } {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  const center = Date.UTC(y - 1, m - 1, d);
  const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
  return { since: iso(center - 86_400_000), until: iso(center + 2 * 86_400_000) };
}
