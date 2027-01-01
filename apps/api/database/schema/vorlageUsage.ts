import { type InferSelectModel } from 'drizzle-orm';
import { date, integer, pgTable, primaryKey, text } from 'drizzle-orm/pg-core';

/**
 * Anonymous per-day tally of Vorlage uses — no user id. Written only by
 * services/sharepicVorlagen/vorlagenNutzung.ts; DDL in
 * migrations/zz_20261209j_vorlage_usage_daily.sql.
 */
export const vorlageUsageDaily = pgTable(
  'vorlage_usage_daily',
  {
    day: date('day').notNull(),
    /** A `vorlageNutzungArtSchema` value. */
    art: text('art').notNull(),
    /** Empty for `privat`. */
    vorlage_id: text('vorlage_id').notNull().default(''),
    count: integer('count').notNull().default(0),
  },
  (table) => [primaryKey({ columns: [table.day, table.art, table.vorlage_id] })]
);

export type VorlageUsageDailyRow = InferSelectModel<typeof vorlageUsageDaily>;
