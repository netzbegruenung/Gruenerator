import { type InferSelectModel } from 'drizzle-orm';
import { jsonb, pgTable, primaryKey, text, timestamp } from 'drizzle-orm/pg-core';

/**
 * Grünerator Wrapped: one frozen story per edition and ref (`platform` or a
 * Landesverband id). `payload` is parsed with its Zod schema on read
 * (`services/wrapped/snapshotStore.ts`); `published_at` NULL means draft.
 * DDL: `migrations/zz_20261203_wrapped_snapshots.sql`.
 */
export const wrappedSnapshots = pgTable(
  'wrapped_snapshots',
  {
    edition: text('edition').notNull(),
    ref: text('ref').notNull(),
    payload: jsonb('payload').notNull(),
    computed_at: timestamp('computed_at', { withTimezone: true }).notNull().defaultNow(),
    published_at: timestamp('published_at', { withTimezone: true }),
  },
  (t) => [primaryKey({ columns: [t.edition, t.ref] })]
);
export type WrappedSnapshotRow = InferSelectModel<typeof wrappedSnapshots>;
