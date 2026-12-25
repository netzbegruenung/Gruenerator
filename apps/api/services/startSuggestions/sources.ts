import { createHash } from 'node:crypto';

import { getPostgresInstance } from '../../database/services/PostgresService.js';
import { NOT_VORLAGE_SNAPSHOT } from '../canvas/canvasRepository.js';
import { memoryService } from '../memory/index.js';

import type { SourceItem, SuggestionSources } from './types.js';

const RECENT_DAYS = 30;
const RECENT_LIMIT = 8;
const MEMORY_LIMIT = 20;
const EXCERPT_MAX = 300;
/** Enough HTML for a 300-character excerpt; inline images can make `content` megabytes long. */
const CONTENT_READ_MAX = 20_000;
const MIN_WORK_ITEMS = 2;

/** Whitespace collapsed, HTML tags removed, cut to 300 characters. */
function excerptOf(raw: string | null): string {
  if (!raw) return '';
  const plain = raw
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return plain.length > EXCERPT_MAX ? `${plain.slice(0, EXCERPT_MAX - 1)}…` : plain;
}

const iso = (d: Date | string) => new Date(d).toISOString();

/**
 * Everything the suggestions may build on: recent chats (title + first user
 * message), recent documents (title + excerpt) and general memories.
 * `null` = no profile.
 *
 * Same filters as `loadRecentWork` in `services/friends/assistenz/inputs.ts`.
 * Document excerpt comes from `content`: measured on the dev database
 * (09.12.2026), `description` was filled in 2 of 1213 live documents,
 * `content` in 451 — always HTML (boards carry JSON, but are excluded).
 */
export async function loadSuggestionSources(userId: string): Promise<SuggestionSources | null> {
  const db = getPostgresInstance();
  const profiles = (await db.query(
    `SELECT locale, ai_consent_at, memory_enabled FROM profiles WHERE id = $1`,
    [userId]
  )) as Array<{
    locale: string | null;
    ai_consent_at: Date | string | null;
    memory_enabled: boolean | null;
  }>;
  const profile = profiles[0];
  if (!profile) return null;

  const hasConsent = profile.ai_consent_at != null;
  const memoryEnabled = profile.memory_enabled !== false;
  const locale = profile.locale === 'de-AT' ? 'de-AT' : 'de-DE';
  if (!hasConsent) return { userId, locale, hasConsent, memoryEnabled, items: [] };

  const [chats, docs, memories] = await Promise.all([
    db.query(
      `SELECT t.id, t.title, t.updated_at, first_msg.content AS first_message
       FROM chat_threads t
       LEFT JOIN LATERAL (
         SELECT m.content FROM chat_messages m
         WHERE m.thread_id = t.id AND m.role = 'user'
         ORDER BY m.created_at LIMIT 1
       ) first_msg ON true
       WHERE t.user_id = $1 AND t.deleted_at IS NULL
         AND COALESCE(t.status, 'regular') = 'regular'
         AND COALESCE(t.thread_type, 'chat') = 'chat' AND t.doc_id IS NULL AND t.site_id IS NULL
         AND t.is_temporary = false
         AND t.friend_id IS NULL
         AND t.title IS NOT NULL AND btrim(t.title) <> ''
         AND t.updated_at > now() - make_interval(days => $2)
         AND EXISTS (SELECT 1 FROM chat_messages m WHERE m.thread_id = t.id AND m.role = 'user')
         AND NOT EXISTS (SELECT 1 FROM daily_briefings b WHERE b.thread_id = t.id)
       ORDER BY t.updated_at DESC
       LIMIT $3`,
      [userId, RECENT_DAYS, RECENT_LIMIT]
    ) as Promise<
      Array<{ id: string; title: string; updated_at: Date | string; first_message: string | null }>
    >,
    db.query(
      `SELECT cd.id, cd.title, cd.updated_at,
              COALESCE(NULLIF(btrim(cd.description), ''), left(cd.content, $4)) AS excerpt
       FROM collaborative_documents cd
       WHERE cd.created_by = $1 AND cd.is_deleted = false AND cd.deleted_at IS NULL
         AND COALESCE(cd.document_subtype, '') NOT IN ('boards', 'video')
         AND ${NOT_VORLAGE_SNAPSHOT}
         AND cd.title IS NOT NULL AND btrim(cd.title) <> ''
         AND cd.updated_at > now() - make_interval(days => $2)
       ORDER BY cd.updated_at DESC
       LIMIT $3`,
      [userId, RECENT_DAYS, RECENT_LIMIT, CONTENT_READ_MAX]
    ) as Promise<
      Array<{ id: string; title: string; updated_at: Date | string; excerpt: string | null }>
    >,
    memoryEnabled ? memoryService.listApplicable(userId, null) : Promise.resolve([]),
  ]);

  const items: SourceItem[] = [
    ...chats.map((c, i) => ({
      ref: `c${i + 1}`,
      kind: 'chat' as const,
      id: c.id,
      title: c.title.trim(),
      excerpt: excerptOf(c.first_message),
      updatedAt: iso(c.updated_at),
    })),
    ...docs.map((d, i) => ({
      ref: `d${i + 1}`,
      kind: 'document' as const,
      id: d.id,
      title: d.title.trim(),
      excerpt: excerptOf(d.excerpt),
      updatedAt: iso(d.updated_at),
    })),
    ...memories.slice(-MEMORY_LIMIT).map((m, i) => ({
      ref: `m${i + 1}`,
      kind: 'memory' as const,
      id: m.id,
      title: null,
      excerpt: excerptOf(m.text),
      updatedAt: iso(m.updated_at),
    })),
  ];
  return { userId, locale, hasConsent, memoryEnabled, items };
}

/** Consent, and at least two recent chats/documents or one memory. Below that: the starter set. */
export function isPersonalizable(s: SuggestionSources): boolean {
  if (!s.hasConsent) return false;
  const work = s.items.filter((i) => i.kind !== 'memory').length;
  const memories = s.items.length - work;
  return work >= MIN_WORK_ITEMS || memories >= 1;
}

/** Changes whenever a source appears, disappears or is edited, and with the locale. */
export function sourceFingerprint(s: SuggestionSources): string {
  const keys = s.items.map((i) => `${i.kind}:${i.id}:${i.updatedAt}`).sort();
  return createHash('sha1')
    .update([s.locale, ...keys].join('\n'))
    .digest('hex');
}
