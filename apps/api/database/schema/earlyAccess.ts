import { type InferSelectModel } from 'drizzle-orm';
import { pgTable, primaryKey, text, timestamp, uuid } from 'drizzle-orm/pg-core';

// Foreign keys: migrations/zz_20261231_early_access_requests.sql.
export const earlyAccessRequests = pgTable(
  'early_access_requests',
  {
    user_id: uuid('user_id').notNull(),
    feature: text('feature').notNull(),
    requested_at: timestamp('requested_at', { withTimezone: true }).notNull().defaultNow(),
    /** Null while it is only a request. */
    granted_at: timestamp('granted_at', { withTimezone: true }),
    granted_by: uuid('granted_by'),
  },
  (table) => [primaryKey({ columns: [table.user_id, table.feature] })]
);

export type EarlyAccessRow = InferSelectModel<typeof earlyAccessRequests>;
