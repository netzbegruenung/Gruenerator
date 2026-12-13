/**
 * Die vom Friend entworfenen Sharepics: eine Zeile je Entwurf in `friend_sharepics`
 * (Merkmale als Spalten für Trends, die Variante als JSON für die Admin-Galerie),
 * dazu Galerie und Trendauswertung für Instanz-Admins.
 *
 * Gespeichert wird nur der Entwurf des Friends, nie eine spätere Bearbeitung der
 * Person. Nach außen geht weder `user_id` noch ein Name.
 */
import {
  sharepicSpecSchema,
  type FriendInsightsLocale,
  type FriendSharepicItem,
  type FriendSharepicTrendDimension,
  type FriendSharepicTrendRow,
  type SharepicVariant,
  type TopicCategory,
} from '@gruenerator/contracts';

import { getPostgresInstance } from '../../database/services/PostgresService/PostgresService.js';
import { firstSlideText } from '../../routes/chat/services/sharepicCreatorVariant.js';
import { createLogger } from '../../utils/logger.js';

import { MIN_LV_SUGGESTIONS, MIN_PEOPLE, stageSql } from './reactionRates.js';

import type { PoolClient } from 'pg';

const log = createLogger('friends:sharepicLog');

export const GALLERY_PAGE_SIZE = 24;

export interface FriendSharepicFeatures {
  canvasType: string;
  brand: string | null;
  format: string | null;
  thema: string | null;
  slideCount: number;
  backgroundKind: string;
  itemTypes: string[];
  text: string;
  textChars: number;
}

/** Merkmale des Entwurfs; `null`, wenn die Variante keine lesbare Creator-Spec trägt. */
export function sharepicFeatures(variant: SharepicVariant): FriendSharepicFeatures | null {
  const parsed = sharepicSpecSchema.safeParse(variant.initialProps['creatorSpec']);
  if (!parsed.success) return null;
  const spec = parsed.data;
  const text = firstSlideText(spec);
  return {
    canvasType: variant.canvasType,
    brand: spec.brand ?? null,
    format: spec.format ?? null,
    thema: spec.thema ?? null,
    slideCount: spec.slides.length,
    backgroundKind: spec.slides[0]!.background.kind,
    itemTypes: [...new Set(spec.slides.flatMap((s) => s.items.map((i) => i.type)))].sort(),
    text,
    textChars: text.length,
  };
}

/**
 * Legt den Entwurf ab, in der Transaktion der Nachricht. Ein Fehler beim Auslesen
 * der Merkmale darf die Nachricht nie verhindern: dann keine Zeile, nur eine Warnung.
 */
export async function logFriendSharepic(
  tx: Pick<PoolClient, 'query'>,
  key: { userId: string; friendId: string; day: string },
  variant: SharepicVariant
): Promise<void> {
  let features: FriendSharepicFeatures | null;
  try {
    features = sharepicFeatures(variant);
  } catch (error) {
    log.warn(`friend sharepic features failed variant=${variant.id}: ${(error as Error).message}`);
    return;
  }
  if (!features) return;
  // Savepoint: ein Fehler beim Schreiben bricht sonst die ganze Transaktion der Nachricht ab.
  await tx.query('SAVEPOINT friend_sharepic');
  try {
    await insertSharepic(tx, key, variant, features);
    await tx.query('RELEASE SAVEPOINT friend_sharepic');
  } catch (error) {
    await tx.query('ROLLBACK TO SAVEPOINT friend_sharepic');
    log.warn(`friend sharepic not logged variant=${variant.id}: ${(error as Error).message}`);
  }
}

async function insertSharepic(
  tx: Pick<PoolClient, 'query'>,
  key: { userId: string; friendId: string; day: string },
  variant: SharepicVariant,
  features: FriendSharepicFeatures
): Promise<void> {
  await tx.query(
    `INSERT INTO friend_sharepics
       (variant_id, user_id, friend_id, day, canvas_type, brand, format, thema, slide_count,
        background_kind, item_types, text, text_chars, variant)
     VALUES ($1, $2::uuid, $3, $4::date, $5, $6, $7, $8, $9, $10, $11::text[], $12, $13, $14::jsonb)
     ON CONFLICT (variant_id) DO NOTHING`,
    [
      variant.id,
      key.userId,
      key.friendId,
      key.day,
      features.canvasType,
      features.brand,
      features.format,
      features.thema,
      features.slideCount,
      features.backgroundKind,
      features.itemTypes,
      features.text,
      features.textChars,
      JSON.stringify(variant),
    ]
  );
}

export interface GalleryQuery {
  locale: FriendInsightsLocale | null;
  landesverband: string | null;
  topic: TopicCategory | null;
  days: number;
  cursor: string | null;
}

/** Keyset-Cursor: Zeitstempel (mit Mikrosekunden, als Text) und Varianten-Id. */
function encodeCursor(createdKey: string, variantId: string): string {
  return Buffer.from(JSON.stringify([createdKey, variantId])).toString('base64url');
}

function decodeCursor(cursor: string): { createdKey: string; variantId: string } | null {
  try {
    const parsed: unknown = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
    if (
      Array.isArray(parsed) &&
      parsed.length === 2 &&
      typeof parsed[0] === 'string' &&
      typeof parsed[1] === 'string' &&
      !Number.isNaN(Date.parse(parsed[0]))
    ) {
      return { createdKey: parsed[0], variantId: parsed[1] };
    }
  } catch {
    // Kaputter Cursor: wie keiner behandelt.
  }
  return null;
}

interface GalleryRow {
  variant_id: string;
  created_key: string;
  created_at: Date;
  kind: FriendSharepicItem['kind'];
  topic: TopicCategory | null;
  landesverband: FriendSharepicItem['landesverband'];
  locale: FriendInsightsLocale | null;
  stage: FriendSharepicItem['stage'];
  variant: SharepicVariant;
}

export async function loadSharepicGallery(
  q: GalleryQuery
): Promise<{ items: FriendSharepicItem[]; nextCursor: string | null }> {
  const cursor = q.cursor ? decodeCursor(q.cursor) : null;
  const rows = (await getPostgresInstance().query(
    `SELECT s.variant_id, s.created_at::text AS created_key, s.created_at,
            r.kind, r.topic, r.landesverband, r.locale, s.variant,
            ${stageSql('r')} AS stage
     FROM friend_sharepics s
     JOIN friend_runs r ON r.user_id = s.user_id AND r.friend_id = s.friend_id AND r.day = s.day
     -- Hat die Person Nachricht oder Thread gelöscht (oder im Papierkorb), zeigt die
     -- Galerie den Entwurf nicht mehr: die Läufe setzen dann thread_id/message_id NULL.
     JOIN chat_threads t ON t.id = r.thread_id AND t.deleted_at IS NULL
     WHERE s.created_at >= NOW() - ($1::int * INTERVAL '1 day')
       AND r.message_id IS NOT NULL
       AND ($2::text IS NULL OR r.locale = $2)
       AND ($3::text IS NULL OR r.landesverband = $3)
       AND ($4::text IS NULL OR r.topic = $4)
       AND ($5::timestamptz IS NULL OR (s.created_at, s.variant_id) < ($5::timestamptz, $6::text))
     ORDER BY s.created_at DESC, s.variant_id DESC
     LIMIT ${GALLERY_PAGE_SIZE + 1}`,
    [
      q.days,
      q.locale,
      q.landesverband,
      q.topic,
      cursor?.createdKey ?? null,
      cursor?.variantId ?? null,
    ]
  )) as GalleryRow[];
  const page = rows.slice(0, GALLERY_PAGE_SIZE);
  const last = page[page.length - 1];
  return {
    items: page.map((r) => ({
      variantId: r.variant_id,
      createdAt: r.created_at.toISOString(),
      kind: r.kind,
      topic: r.topic,
      landesverband: r.landesverband,
      locale: r.locale,
      stage: r.stage,
      variant: r.variant,
    })),
    nextCursor:
      rows.length > GALLERY_PAGE_SIZE && last
        ? encodeCursor(last.created_key, last.variant_id)
        : null,
  };
}

/** Wert und Quelle je Dimension; feste Ausdrücke, nie Nutzereingabe im SQL. */
const DIMENSIONS: Record<FriendSharepicTrendDimension, { value: string; from: string }> = {
  topic: { value: `COALESCE(r.topic, 'ohne')`, from: '' },
  format: { value: `COALESCE(s.format, 'standard')`, from: '' },
  background_kind: { value: 's.background_kind', from: '' },
  slide_count: { value: 's.slide_count::text', from: '' },
  item_type: { value: 'it.value', from: 'CROSS JOIN LATERAL unnest(s.item_types) AS it(value)' },
};

export interface TrendQuery {
  locale: FriendInsightsLocale;
  landesverband: string | null;
  days: number;
  dimension: FriendSharepicTrendDimension;
}

export async function loadSharepicTrends(q: TrendQuery): Promise<FriendSharepicTrendRow[]> {
  const dim = DIMENSIONS[q.dimension];
  const rows = (await getPostgresInstance().query(
    `SELECT week::text AS week, value,
            COUNT(*)::int AS drafts,
            COUNT(DISTINCT user_id)::int AS people,
            COUNT(*) FILTER (WHERE stage >= 1 OR feedback = 'positive')::int AS reacted
     FROM (
       SELECT date_trunc('week', s.created_at AT TIME ZONE 'Europe/Berlin')::date AS week,
              ${dim.value} AS value, r.user_id, r.feedback, ${stageSql('r')} AS stage
       FROM friend_sharepics s
       JOIN friend_runs r ON r.user_id = s.user_id AND r.friend_id = s.friend_id AND r.day = s.day
       ${dim.from}
       WHERE r.outcome = 'posted' AND r.locale = $1
         AND s.created_at >= NOW() - ($2::int * INTERVAL '1 day')
         AND ($3::text IS NULL OR r.landesverband = $3)
     ) x
     GROUP BY week, value
     HAVING COUNT(DISTINCT user_id) >= ${MIN_PEOPLE}
       AND (NOT $4::boolean OR COUNT(*) >= ${MIN_LV_SUGGESTIONS})
     ORDER BY week DESC, value`,
    [q.locale, q.days, q.landesverband, q.landesverband !== null]
  )) as { week: string; value: string; drafts: number; people: number; reacted: number }[];
  return rows.map((r) => ({
    week: r.week,
    value: r.value,
    drafts: r.drafts,
    people: r.people,
    reactionRate: r.drafts > 0 ? r.reacted / r.drafts : 0,
  }));
}
