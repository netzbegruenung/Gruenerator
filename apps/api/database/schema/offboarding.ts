/**
 * Drizzle schema for the Grünes-Netz offboarding run history.
 *
 * Runtime DDL lives in database/postgres/migrations/zz_20261216_offboarding_runs.sql;
 * this file is the type source.
 */
import { type OffboardingRunStatus } from '@gruenerator/contracts';
import { type InferSelectModel } from 'drizzle-orm';
import { index, integer, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';

export const offboardingRuns = pgTable(
  'offboarding_runs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    status: text('status').$type<OffboardingRunStatus>().notNull(),
    started_by: uuid('started_by'),
    deleted: integer('deleted').notNull().default(0),
    anonymized: integer('anonymized').notNull().default(0),
    not_found: integer('not_found').notNull().default(0),
    failed: integer('failed').notNull().default(0),
    retries_processed: integer('retries_processed').notNull().default(0),
    error_message: text('error_message'),
    started_at: timestamp('started_at', { withTimezone: true, mode: 'string' })
      .notNull()
      .defaultNow(),
    finished_at: timestamp('finished_at', { withTimezone: true, mode: 'string' }),
  },
  (t) => [index('idx_offboarding_runs_started_at').on(t.started_at)]
);
export type OffboardingRunRow = InferSelectModel<typeof offboardingRuns>;
