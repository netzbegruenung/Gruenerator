import { type BelegMeta, type ReisekostenServerState } from '@gruenerator/contracts';
import { type InferSelectModel, sql } from 'drizzle-orm';
import {
  boolean,
  customType,
  index,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

// Saved Reisekostenabrechnungen. See
// migrations/zz_20261008_reisekosten_abrechnungen.sql: `state` never carries
// address, phone or bank details, `belege` only metadata — never the files.
export const reisekostenAbrechnungen = pgTable(
  'reisekosten_abrechnungen',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    user_id: uuid('user_id').notNull(),
    /** Stable 6-char slug key; the name part of the slug follows `titel`. */
    slug_suffix: text('slug_suffix').notNull(),
    titel: text('titel').notNull().default(''),
    /** 'entwurf' | 'eingereicht' — CHECK in the migration, z.enum at the HTTP edge. */
    status: text('status').notNull().default('entwurf'),
    state: jsonb('state').$type<ReisekostenServerState>().notNull(),
    /** The chat it was made in, so a later turn there edits it instead of making a second. */
    thread_id: uuid('thread_id'),
    belege: jsonb('belege')
      .$type<BelegMeta[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updated_at: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    deleted_at: timestamp('deleted_at', { withTimezone: true }),
  },
  (t) => [
    index('idx_reisekosten_abrechnungen_user_updated')
      .on(t.user_id, t.updated_at.desc())
      .where(sql`deleted_at IS NULL`),
    uniqueIndex('uq_reisekosten_abrechnungen_slug_suffix')
      .on(t.slug_suffix)
      .where(sql`deleted_at IS NULL`),
  ]
);

export type ReisekostenAbrechnungRow = InferSelectModel<typeof reisekostenAbrechnungen>;

// Fixed details for every claim (Einstellungen → Reisekosten). See
// migrations/zz_20261214_reisekosten_profile.sql: bank details are not here,
// they stay in the browser.
export const reisekostenProfile = pgTable('reisekosten_profile', {
  user_id: uuid('user_id').primaryKey(),
  funktion: text('funktion').notNull().default(''),
  wahl_beschluss_vom: text('wahl_beschluss_vom').notNull().default(''),
  strasse: text('strasse').notNull().default(''),
  hausnr: text('hausnr').notNull().default(''),
  plz: text('plz').notNull().default(''),
  ort: text('ort').notNull().default(''),
  telefon: text('telefon').notNull().default(''),
  /** `bund` or a `landesverbaende.id`; null = none chosen (NRW). */
  gliederung: text('gliederung'),
  updated_at: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export type ReisekostenProfilRow = InferSelectModel<typeof reisekostenProfile>;

const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType() {
    return 'bytea';
  },
});

// Form and rates per Gliederung (experimental). See
// migrations/zz_20261215_reisekosten_vorgaben.sql: user_id NULL = set by the
// Gliederung's admins, else the person's own.
export const reisekostenVorgaben = pgTable('reisekosten_vorgaben', {
  id: uuid('id').primaryKey().defaultRandom(),
  gliederung: text('gliederung').notNull(),
  user_id: uuid('user_id'),
  saetze: jsonb('saetze'),
  saetze_aus_formular: boolean('saetze_aus_formular').notNull().default(false),
  saetze_fehlen: jsonb('saetze_fehlen').notNull().default([]),
  formular_name: text('formular_name'),
  formular_art: text('formular_art'),
  formular_fuellart: text('formular_fuellart'),
  formular_bytes: bytea('formular_bytes'),
  formular_felder: jsonb('formular_felder'),
  formular_hochgeladen_am: timestamp('formular_hochgeladen_am', { withTimezone: true }),
  updated_by: uuid('updated_by'),
  updated_at: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export type ReisekostenVorgabeRow = InferSelectModel<typeof reisekostenVorgaben>;
