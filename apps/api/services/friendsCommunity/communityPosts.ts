/**
 * Friends-Community, Posts: eine Kopie der Chat-Antwort, wenn jemand einen
 * Social-Media-Text kopiert. Das Web meldet nur die Nachrichten-ID; alles andere
 * entscheidet dieser Dienst.
 *
 * Nur nach Einwilligung (`profiles.friends_share_consent = true`, Einstellungen →
 * Friends). Die ältere `sharepic_quality_consent` zählt hier nicht: sie nennt nur
 * Sharepics. Nie gespeichert: temporäre Chats, Chats mit einem Friend (Soli liest
 * dort Kalender und Karten), Antworten an andere Personen in einem geteilten Chat,
 * Antworten ohne mitgeliefertes Social-Rezept und Texte mit Kontaktdaten.
 *
 * Die Zeile fällt mit der Nachricht, mit dem Konto, mit dem Widerruf und nach
 * `RETENTION_DAYS` (Sweeper in `sharepicQuality.ts`).
 */
import { recipesUsedSchema, type CommunityPostListResponse } from '@gruenerator/contracts';
import { isSocialRecipe, SKILLS } from '@gruenerator/shared/agents';

import { getPostgresInstance } from '../../database/services/PostgresService/PostgresService.js';
import { createLogger } from '../../utils/logger.js';

import { decodeCursor, encodeCursor, RETENTION_DAYS } from './retention.js';

const log = createLogger('communityPosts');

export const PAGE_SIZE = 24;

const EMAIL = /[\w.%+-]+@[\w-]+\.[\w.-]+/;
/** `1.1.`, `01.01.2027`: digits and dots like a phone number, but none. */
const DATE = /\b\d{1,2}\.\s?\d{1,2}\.(?:\s?\d{2,4})?/g;
const PHONE = /(?:\+|\b0)\d[\d\s/().-]{5,}\d/;

export function hasContactData(text: string): boolean {
  return EMAIL.test(text) || PHONE.test(text.replace(DATE, ' '));
}

/** The shipped social recipe a message was written with, if any. */
function socialRecipeOf(recipes: unknown): string | null {
  const parsed = recipesUsedSchema.safeParse(recipes);
  if (!parsed.success) return null;
  return parsed.data.find((r) => r.source !== 'user' && isSocialRecipe(r.mention))?.mention ?? null;
}

export type CaptureResult =
  'stored' | 'not_stored' | 'not_shareable' | 'no_social_recipe' | 'contact_data';

/** Stores a copied post if the person consented and nothing rules it out. */
export async function captureCommunityPost(args: {
  userId: string;
  messageId: string;
}): Promise<CaptureResult> {
  const { userId, messageId } = args;
  const pg = getPostgresInstance();
  const rows = (await pg.query(
    `SELECT m.content, m.thread_id, m.created_at,
            m.tool_results->'recipesUsed' AS recipes, COALESCE(p.locale, 'de-DE') AS locale
     FROM chat_messages m
     JOIN chat_threads t ON t.id = m.thread_id AND t.deleted_at IS NULL
     JOIN profiles p ON p.id = t.user_id
     WHERE m.id = $1 AND m.role = 'assistant' AND m.user_id = $2 AND t.user_id = $2
       AND t.is_temporary = false AND t.friend_id IS NULL
       AND p.friends_share_consent = true`,
    [messageId, userId]
  )) as Array<{
    content: string | null;
    thread_id: string;
    created_at: Date;
    recipes: unknown;
    locale: string;
  }>;
  const message = rows[0];
  if (!message?.content?.trim()) return 'not_shareable';

  const recipe = socialRecipeOf(message.recipes);
  if (!recipe) {
    // „kürzer bitte" often runs without the recipe: counted here to learn how often.
    const earlier = (await pg.query(
      `SELECT tool_results->'recipesUsed' AS recipes FROM chat_messages
       WHERE thread_id = $1 AND role = 'assistant' AND created_at < $2
         AND tool_results->'recipesUsed' IS NOT NULL`,
      [message.thread_id, message.created_at]
    )) as Array<{ recipes: unknown }>;
    const followUp = earlier.some((r) => socialRecipeOf(r.recipes) !== null);
    log.info(`[capture] skipped reason=no_social_recipe followUp=${followUp}`);
    return 'no_social_recipe';
  }
  if (hasContactData(message.content)) {
    log.info('[capture] skipped reason=contact_data');
    return 'contact_data';
  }

  // FOR SHARE reads the latest row, not the statement snapshot: a revocation
  // committing meanwhile is seen, a later one waits and its DELETE finds the row.
  const inserted = (await pg.query(
    `INSERT INTO friend_community_posts (message_id, user_id, content, recipe, locale)
     SELECT $1::uuid, $2::uuid, $3::text, $4::text, $5::text
     WHERE EXISTS (
       SELECT 1 FROM profiles WHERE id = $2::uuid AND friends_share_consent = true FOR SHARE
     )
     ON CONFLICT (message_id) DO NOTHING
     RETURNING message_id`,
    [messageId, userId, message.content, recipe, message.locale]
  )) as Array<{ message_id: string }>;
  return inserted.length > 0 ? 'stored' : 'not_stored';
}

/** Widerruf: every shared post of the person goes, unless they consent after all. */
export async function deleteCommunityPostsOf(userId: string): Promise<number> {
  const rows = (await getPostgresInstance().query(
    `DELETE FROM friend_community_posts
     WHERE user_id = $1 AND NOT EXISTS (
       SELECT 1 FROM profiles WHERE id = $1 AND friends_share_consent = true
     )
     RETURNING message_id`,
    [userId]
  )) as Array<{ message_id: string }>;
  return rows.length;
}

const recipeTitle = (mention: string): string =>
  SKILLS.find((s) => s.mention === mention)?.title ?? mention;

/**
 * Newest first, without the person. A post whose chat is in the Papierkorb or
 * whose person revoked drops out at once; the cascade and the sweep remove it.
 */
export async function listCommunityPosts(
  cursorText: string | null
): Promise<CommunityPostListResponse> {
  const cursor = cursorText ? decodeCursor(cursorText) : null;
  const rows = (await getPostgresInstance().query(
    `SELECT c.message_id, c.created_at::text AS created_key, c.created_at, c.content, c.recipe
     FROM friend_community_posts c
     JOIN chat_messages m ON m.id = c.message_id
     JOIN chat_threads t ON t.id = m.thread_id AND t.deleted_at IS NULL
     JOIN profiles p ON p.id = c.user_id AND p.friends_share_consent = true
     WHERE c.created_at >= NOW() - ($1::int * INTERVAL '1 day')
       AND ($2::timestamptz IS NULL OR (c.created_at, c.message_id) < ($2::timestamptz, $3::uuid))
     ORDER BY c.created_at DESC, c.message_id DESC
     LIMIT $4`,
    [RETENTION_DAYS, cursor?.createdKey ?? null, cursor?.id ?? null, PAGE_SIZE + 1]
  )) as Array<{
    message_id: string;
    created_key: string;
    created_at: Date;
    content: string;
    recipe: string;
  }>;
  const page = rows.slice(0, PAGE_SIZE);
  const last = page[page.length - 1];
  return {
    items: page.map((r) => ({
      messageId: r.message_id,
      createdAt: r.created_at.toISOString(),
      content: r.content,
      recipe: recipeTitle(r.recipe),
    })),
    nextCursor:
      rows.length > PAGE_SIZE && last ? encodeCursor(last.created_key, last.message_id) : null,
  };
}

export async function sweepCommunityPosts(): Promise<number> {
  const rows = (await getPostgresInstance().query(
    `DELETE FROM friend_community_posts c
     WHERE c.created_at < NOW() - ($1::int * INTERVAL '1 day')
        OR NOT EXISTS (
          SELECT 1 FROM profiles p WHERE p.id = c.user_id AND p.friends_share_consent = true
        )
     RETURNING c.message_id`,
    [RETENTION_DAYS]
  )) as Array<{ message_id: string }>;
  if (rows.length > 0) log.info(`[sweep] deleted ${rows.length} expired or revoked posts`);
  return rows.length;
}
