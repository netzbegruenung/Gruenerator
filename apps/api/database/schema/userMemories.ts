import { type MemoryKind, type MemoryOrigin } from '@gruenerator/contracts';
import { pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';

import type { InferSelectModel } from 'drizzle-orm';

/**
 * The person's explicit memory. Postgres is the source of truth; Qdrant only
 * mirrors `kind = 'fakt'` rows for retrieval (see services/memory/memoryStore.ts).
 * DDL lives in database/postgres/migrations/zz_20260901_user_memories.sql
 * (source CHECK widened in zz_20261203b_user_memories_origin.sql, `group_id`
 * added in zz_20261203d_user_memories_group.sql).
 */
export const user_memories = pgTable('user_memories', {
  id: uuid('id').primaryKey().defaultRandom(),
  user_id: uuid('user_id').notNull(),
  // Text column with a CHECK in SQL; narrowed here so callers get the union.
  kind: text('kind').$type<MemoryKind>().notNull(),
  text: text('text').notNull(),
  // Holds the origin; the wire's two-valued `source` is projected from it.
  source: text('source').$type<MemoryOrigin>().notNull(),
  thread_id: uuid('thread_id'),
  // Projekt-Gedächtnis: null = applies everywhere, else only in the person's
  // chats of this project (FK groups ON DELETE CASCADE in SQL).
  group_id: uuid('group_id'),
  created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updated_at: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export type UserMemoryRow = InferSelectModel<typeof user_memories>;
