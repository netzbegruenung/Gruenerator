/**
 * The two stores behind the user's explicit memory.
 *
 * Postgres (`user_memories`) is the source of truth — every list, every export,
 * every "Nr. 3" the model addresses comes from here. Qdrant (`user_memories`
 * collection) only mirrors `kind = 'fakt'` rows so that a person with many
 * facts gets the ones that fit the question; instructions never go there
 * because they are always in the prompt. A missing vector therefore costs
 * retrieval, never the memory itself.
 *
 * Both halves are behind small interfaces so `memoryService` and the loop tool
 * can be exercised against in-memory fakes.
 */
import * as crypto from 'crypto';

import { and, asc, eq, isNull, sql, type SQL } from 'drizzle-orm';

import { user_memories, type UserMemoryRow } from '../../database/schema/index.js';
import { getDrizzleInstance } from '../../database/services/DrizzleService.js';
import { getQdrantInstance } from '../../database/services/QdrantService/index.js';
import { type QdrantOperations } from '../../database/services/QdrantService/operations/index.js';
import { createLogger } from '../../utils/logger.js';
import { mistralEmbeddingService } from '../mistral/index.js';

import type { QdrantFilter } from '../../database/services/QdrantService/types.js';
import type { MemoryKind, MemoryOrigin, MemorySource } from '@gruenerator/contracts';

const log = createLogger('MemoryStore');

/** Same collection the mem0 layer used. Its old points carry no `kind`
 *  payload, so every filter below excludes them for free; a one-off script
 *  (`scripts/dropLegacyMem0Points.ts`) removes them for good. */
export const USER_MEMORIES_COLLECTION = 'user_memories';

/**
 * Rank only: 0 keeps every hit. mistral-embed puts any two short German sentences
 * above ~0.55 cosine, and the unrelated facts overlap the relevant ones
 * (measured 2026-09-23: 7 relevant pairs 0.72–0.83, 119 unrelated 0.55–0.79),
 * so no threshold separates them — the old 0.3 filtered nothing. Nor could
 * one help: an empty result falls back to the most recent facts
 * (`memoryRetrieval.ts`), which are no more relevant than low-ranked hits.
 * The rank does the work: the relevant fact came first for every query.
 */
const FACT_SCORE_FLOOR = 0;

export interface NewMemory {
  userId: string;
  kind: MemoryKind;
  text: string;
  source: MemoryOrigin;
  threadId: string | null;
  /** Projekt-Gedächtnis: the project the entry applies in; null = everywhere.
   *  The caller has checked membership — the store does not. */
  groupId: string | null;
}

/** Which of the person's entries a read or a cap counts: the general ones
 *  (`null`) or those of one project. */
export type MemoryScope = string | null;

export interface MemoryDb {
  /** All rows of the person, oldest first — the order the prompt numbers them in. */
  list(userId: string): Promise<UserMemoryRow[]>;
  /** The rows of one scope only (general, or one project), oldest first. */
  listScope(userId: string, scope: MemoryScope): Promise<UserMemoryRow[]>;
  /** Exact-text duplicate (case- and whitespace-insensitive) in that scope, or null. */
  findByText(
    userId: string,
    normalizedText: string,
    scope: MemoryScope
  ): Promise<UserMemoryRow | null>;
  insert(row: NewMemory): Promise<UserMemoryRow>;
  /** Null when the row is not the person's (fail closed, never someone else's).
   *  `source` is who edited it: an edit makes the text that person's (or the
   *  chat's), whatever its origin was. */
  update(
    userId: string,
    id: string,
    text: string,
    source: MemorySource
  ): Promise<UserMemoryRow | null>;
  /** The automatic review rewording one of its own entries: matches only a
   *  row of the person in `scope` whose stored source is still `auto`, and
   *  keeps it `auto`. Null when no such row exists (edited, removed, other
   *  scope, other person). */
  replaceAuto(
    userId: string,
    id: string,
    text: string,
    scope: MemoryScope
  ): Promise<UserMemoryRow | null>;
  remove(userId: string, id: string): Promise<UserMemoryRow | null>;
  /** Taking back an add of the automatic review: deletes only while the
   *  stored source is still `auto`. Null when the person edited the row in
   *  the meantime (it became theirs) or it is gone. */
  removeAuto(userId: string, id: string): Promise<UserMemoryRow | null>;
  removeAll(userId: string): Promise<number>;
  /** The person's entries of one project — on leaving or being removed. */
  removeForGroup(userId: string, groupId: string): Promise<number>;
}

export interface MemoryVectors {
  upsert(row: UserMemoryRow): Promise<void>;
  remove(id: string): Promise<void>;
  removeAll(userId: string): Promise<void>;
  /** The person's points of one project. */
  removeForGroup(userId: string, groupId: string): Promise<void>;
  /** Every point of a project, whoever wrote it — after the project is purged. */
  removeGroup(groupId: string): Promise<void>;
  /** Ids of the person's facts closest to the query, best first: the general
   *  ones plus, when `groupId` is set, that project's. Never another project's. */
  search(userId: string, query: string, limit: number, groupId: MemoryScope): Promise<string[]>;
}

const scopeSql = (scope: MemoryScope): SQL =>
  scope === null ? isNull(user_memories.group_id) : eq(user_memories.group_id, scope);

/** What the dedup compares: trimmed, single-spaced, case-folded. */
export function normalizeMemoryText(text: string): string {
  return text.trim().replace(/\s+/g, ' ').toLowerCase();
}

export const drizzleMemoryDb: MemoryDb = {
  async list(userId) {
    const db = getDrizzleInstance();
    return db
      .select()
      .from(user_memories)
      .where(eq(user_memories.user_id, userId))
      .orderBy(asc(user_memories.created_at));
  },
  async listScope(userId, scope) {
    const db = getDrizzleInstance();
    return db
      .select()
      .from(user_memories)
      .where(and(eq(user_memories.user_id, userId), scopeSql(scope)))
      .orderBy(asc(user_memories.created_at));
  },
  async findByText(userId, normalizedText, scope) {
    const db = getDrizzleInstance();
    const rows = await db
      .select()
      .from(user_memories)
      .where(
        and(
          eq(user_memories.user_id, userId),
          scopeSql(scope),
          // `\\s`: a single backslash dies in the template literal (`\s` cooks to `s`),
          // and the regex would then replace every run of the letter s.
          sql`lower(regexp_replace(btrim(${user_memories.text}), '\\s+', ' ', 'g')) = ${normalizedText}`
        )
      )
      .limit(1);
    return rows[0] ?? null;
  },
  async insert(row) {
    const db = getDrizzleInstance();
    const [inserted] = await db
      .insert(user_memories)
      .values({
        user_id: row.userId,
        kind: row.kind,
        text: row.text,
        source: row.source,
        thread_id: row.threadId,
        group_id: row.groupId,
      })
      .returning();
    return inserted;
  },
  async update(userId, id, text, source) {
    const db = getDrizzleInstance();
    const [updated] = await db
      .update(user_memories)
      .set({ text, source, updated_at: new Date() })
      .where(and(eq(user_memories.user_id, userId), eq(user_memories.id, id)))
      .returning();
    return updated ?? null;
  },
  async replaceAuto(userId, id, text, scope) {
    const db = getDrizzleInstance();
    const [updated] = await db
      .update(user_memories)
      .set({ text, updated_at: new Date() })
      .where(
        and(
          eq(user_memories.user_id, userId),
          eq(user_memories.id, id),
          eq(user_memories.source, 'auto'),
          scopeSql(scope)
        )
      )
      .returning();
    return updated ?? null;
  },
  async remove(userId, id) {
    const db = getDrizzleInstance();
    const [removed] = await db
      .delete(user_memories)
      .where(and(eq(user_memories.user_id, userId), eq(user_memories.id, id)))
      .returning();
    return removed ?? null;
  },
  async removeAuto(userId, id) {
    const db = getDrizzleInstance();
    const [removed] = await db
      .delete(user_memories)
      .where(
        and(
          eq(user_memories.user_id, userId),
          eq(user_memories.id, id),
          eq(user_memories.source, 'auto')
        )
      )
      .returning();
    return removed ?? null;
  },
  async removeAll(userId) {
    const db = getDrizzleInstance();
    const removed = await db
      .delete(user_memories)
      .where(eq(user_memories.user_id, userId))
      .returning({ id: user_memories.id });
    return removed.length;
  },
  async removeForGroup(userId, groupId) {
    const db = getDrizzleInstance();
    const removed = await db
      .delete(user_memories)
      .where(and(eq(user_memories.user_id, userId), eq(user_memories.group_id, groupId)))
      .returning({ id: user_memories.id });
    return removed.length;
  },
};

/** Stable 52-bit numeric point id from the memory UUID (Qdrant wants numbers). */
function pointId(memoryId: string): number {
  const hash = crypto.createHash('sha256').update(memoryId).digest('hex');
  return parseInt(hash.substring(0, 13), 16);
}

async function ops(): Promise<QdrantOperations> {
  const qdrant = getQdrantInstance();
  await qdrant.init();
  return qdrant.operations!;
}

export const qdrantMemoryVectors: MemoryVectors = {
  async upsert(row) {
    await mistralEmbeddingService.init();
    const vector = await mistralEmbeddingService.generateEmbedding(row.text);
    const q = await ops();
    await q.batchUpsert(USER_MEMORIES_COLLECTION, [
      {
        id: pointId(row.id),
        vector,
        payload: {
          memory_id: row.id,
          user_id: row.user_id,
          kind: row.kind,
          text: row.text,
          // Points without the field (written before #5944) count as general.
          group_id: row.group_id,
        },
      },
    ]);
  },
  async remove(id) {
    const q = await ops();
    const filter: QdrantFilter = { must: [{ key: 'memory_id', match: { value: id } }] };
    await q.batchDelete(USER_MEMORIES_COLLECTION, filter);
  },
  async removeAll(userId) {
    const q = await ops();
    // No `kind` clause on purpose: this also sweeps the person's legacy mem0
    // points, which is exactly what "alle Erinnerungen löschen" promises.
    const filter: QdrantFilter = { must: [{ key: 'user_id', match: { value: userId } }] };
    await q.batchDelete(USER_MEMORIES_COLLECTION, filter);
  },
  async removeForGroup(userId, groupId) {
    const q = await ops();
    const filter: QdrantFilter = {
      must: [
        { key: 'user_id', match: { value: userId } },
        { key: 'group_id', match: { value: groupId } },
      ],
    };
    await q.batchDelete(USER_MEMORIES_COLLECTION, filter);
  },
  async removeGroup(groupId) {
    const q = await ops();
    const filter: QdrantFilter = { must: [{ key: 'group_id', match: { value: groupId } }] };
    await q.batchDelete(USER_MEMORIES_COLLECTION, filter);
  },
  async search(userId, query, limit, groupId) {
    await mistralEmbeddingService.init();
    const vector = await mistralEmbeddingService.generateQueryEmbedding(query);
    const q = await ops();
    const filter: QdrantFilter = {
      must: [
        { key: 'user_id', match: { value: userId } },
        { key: 'kind', match: { value: 'fakt' } },
        ...(groupId === null ? [{ is_empty: { key: 'group_id' } }] : []),
      ],
      // In a project: general facts (no `group_id`) or this project's — never
      // another project's. Top-level `should` next to `must` needs one match.
      ...(groupId === null
        ? {}
        : {
            should: [
              { is_empty: { key: 'group_id' } },
              { key: 'group_id', match: { value: groupId } },
            ],
          }),
    };
    const hits = await q.vectorSearch(USER_MEMORIES_COLLECTION, vector, filter, {
      limit,
      threshold: FACT_SCORE_FLOOR,
    });
    const ids = hits
      .map((h) => (h.payload?.memory_id as string | undefined) ?? null)
      .filter((id): id is string => typeof id === 'string');
    log.debug(
      `[Memory] fact search: ${ids.length}/${limit} hits, scores ${hits.map((h) => h.score.toFixed(3)).join(', ')}`
    );
    return ids;
  },
};
