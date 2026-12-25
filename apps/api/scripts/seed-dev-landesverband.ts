/**
 * Test-Landesverband „Grüne Mallorca (Test)" — NUR lokal, NUR für den Dev-Bypass-Nutzer.
 *
 * Legt den LV `test-mallorca` an, macht den Dev-Nutzer zu dessen LV-Admin und
 * Mitglied (`profiles.landesverband_id`), legt das automatische LV-Projekt an
 * und füllt Sprecher*innen, Lage im Land und eine Rezept-Notiz — genug, um den
 * Reiter „Landesverband" in den Einstellungen durchzuspielen.
 *
 * Der LV steht bewusst NICHT in `LANDESVERBAENDE` (packages/shared): Admin-Zugang
 * (`landesverband_admins`), Mitgliederliste und Reiter lesen nur Postgres. Rollen-
 * abgeleitete Inhalte (LV-Agents/-Rezepte, Notebook-Freigaben) gibt es für diesen
 * LV deshalb nicht.
 *
 *   cd apps/api
 *   npx tsx scripts/seed-dev-landesverband.ts
 *   npx tsx scripts/seed-dev-landesverband.ts --reset
 *
 * Was der Reset zurücksetzt, steht in `.cache/dev-landesverband-seed.json`
 * (bisherige `profiles.landesverband_id` des Dev-Nutzers).
 */
import 'dotenv/config';

import crypto from 'crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'fs';
import { dirname, resolve } from 'path';
import { fileURLToPath } from 'url';

import { generateSlugSuffix } from '../../../packages/shared/src/utils/slug.js';

import { getPostgresInstance } from '../database/services/PostgresService.js';

const DEV_USER = '00000000-0000-4000-a000-000000000001';
const LV_ID = 'test-mallorca';
const LV_NAME = 'Grüne Mallorca (Test)';
const SEED_FILE = resolve(
  dirname(fileURLToPath(import.meta.url)),
  '../../../.cache/dev-landesverband-seed.json'
);

interface Ledger {
  previousLandesverbandId: string | null;
}

function guard(): void {
  if (process.env.NODE_ENV === 'production')
    throw new Error('Refusing to seed: NODE_ENV=production');
  if (process.env.ALLOW_DEV_AUTH_BYPASS !== 'true')
    throw new Error('Refusing to seed: ALLOW_DEV_AUTH_BYPASS is not true');
  const host = process.env.POSTGRES_HOST ?? 'localhost';
  if (!['localhost', '127.0.0.1', '::1', 'postgres'].includes(host))
    throw new Error(`Refusing to seed: POSTGRES_HOST=${host} is not local`);
}

const db = () => getPostgresInstance();

function readLedger(): Ledger | null {
  try {
    return JSON.parse(readFileSync(SEED_FILE, 'utf8')) as Ledger;
  } catch {
    return null;
  }
}

function writeLedger(ledger: Ledger): void {
  mkdirSync(dirname(SEED_FILE), { recursive: true });
  writeFileSync(SEED_FILE, JSON.stringify(ledger, null, 2));
}

async function tableExists(name: string): Promise<boolean> {
  const rows = (await db().query(
    `SELECT 1 FROM information_schema.tables WHERE table_schema = current_schema() AND table_name = $1`,
    [name]
  )) as unknown[];
  return rows.length > 0;
}

async function ensureDevUser(): Promise<{ landesverband_id: string | null }> {
  await db().query(
    `INSERT INTO profiles (id, email, display_name) VALUES ($1, 'dev@localhost', 'Development User')
     ON CONFLICT (id) DO NOTHING`,
    [DEV_USER]
  );
  const row = (await db().queryOne(`SELECT landesverband_id FROM profiles WHERE id = $1`, [
    DEV_USER,
  ])) as { landesverband_id: string | null };
  return row;
}

async function reset(): Promise<void> {
  const ledger = readLedger();
  const group = (await db().queryOne(`SELECT id FROM groups WHERE auto_landesverband = $1`, [
    LV_ID,
  ])) as { id: string } | null;
  if (group) {
    await db().query(`DELETE FROM group_content_shares WHERE group_id = $1`, [group.id]);
    await db().query(`DELETE FROM group_memberships WHERE group_id = $1`, [group.id]);
    await db().query(`DELETE FROM groups WHERE id = $1`, [group.id]);
  }
  await db().query(`DELETE FROM landesverbaende WHERE id = $1`, [LV_ID]); // cascades admins, notes, spokespeople
  // FK ON DELETE SET NULL hat landesverband_id schon geleert; frühere Zuordnung zurück.
  if (ledger?.previousLandesverbandId) {
    await db().query(`UPDATE profiles SET landesverband_id = $2 WHERE id = $1`, [
      DEV_USER,
      ledger.previousLandesverbandId,
    ]);
  }
  writeLedger({ previousLandesverbandId: null });
  console.log(
    `reset: ${LV_ID} entfernt${group ? ', Projekt entfernt' : ''}; landesverband_id des Dev-Nutzers ${
      ledger?.previousLandesverbandId ? `auf "${ledger.previousLandesverbandId}" zurück` : 'NULL'
    }`
  );
}

async function seed(): Promise<void> {
  const user = await ensureDevUser();
  const ledger = readLedger();
  // Nur beim ersten Lauf merken, sonst überschreibt der zweite Lauf den echten Vorwert.
  if (user.landesverband_id !== LV_ID || !ledger) {
    writeLedger({
      previousLandesverbandId: user.landesverband_id === LV_ID ? null : user.landesverband_id,
    });
  }

  await db().query(
    `INSERT INTO landesverbaende (id, name, country, email_domains)
       VALUES ($1, $2, 'DE', ARRAY['gruene-mallorca.test'])
     ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, email_domains = EXCLUDED.email_domains`,
    [LV_ID, LV_NAME]
  );
  await db().query(`UPDATE profiles SET landesverband_id = $2 WHERE id = $1`, [DEV_USER, LV_ID]);
  await db().query(
    `INSERT INTO landesverband_admins (landesverband_id, user_id, assigned_by)
       VALUES ($1, $2, $2)
     ON CONFLICT (landesverband_id, user_id) DO NOTHING`,
    [LV_ID, DEV_USER]
  );

  // Projekt von Hand: `landesverbandProjectSeed` kennt nur Einträge aus LANDESVERBAENDE,
  // und `syncLandesverbandAccess` verlangt LV-Domain-Mail + Registry-Rolle.
  const group = (await db().queryOne(
    `INSERT INTO groups (name, description, created_by, join_token, slug_suffix, group_type, auto_landesverband)
       VALUES ($1, $2, NULL, $3, $4, 'standard', $5)
     ON CONFLICT (auto_landesverband) DO NOTHING
     RETURNING id`,
    [
      `Grüne Mallorca`,
      'Test-Projekt des Test-Landesverbands (dev seed).',
      crypto.randomBytes(16).toString('hex'),
      generateSlugSuffix(),
      LV_ID,
    ]
  )) as { id: string } | null;
  const groupId =
    group?.id ??
    (
      (await db().queryOne(`SELECT id FROM groups WHERE auto_landesverband = $1`, [LV_ID])) as {
        id: string;
      }
    ).id;
  await db().query(
    `INSERT INTO group_memberships (group_id, user_id, role) VALUES ($1, $2, 'admin')
     ON CONFLICT (group_id, user_id) DO NOTHING`,
    [groupId, DEV_USER]
  );

  let extras = 'Inhalts-Tabellen fehlen (Migration zz_20261203 nicht gelaufen) — übersprungen';
  if (await tableExists('landesverband_spokespeople')) {
    await db().query(
      `UPDATE landesverbaende
          SET head_of_government = 'Test-Regierungschef*in', coalition = 'Grüne, Test-Partei',
              in_state_parliament = true
        WHERE id = $1`,
      [LV_ID]
    );
    await db().query(`DELETE FROM landesverband_spokespeople WHERE landesverband_id = $1`, [LV_ID]);
    await db().query(
      `INSERT INTO landesverband_spokespeople (landesverband_id, name, role_title, position, updated_by)
       VALUES ($1, 'Test Vorsitzende A', 'Landesvorsitzende', 0, $2),
              ($1, 'Test Vorsitzender B', 'Landesvorsitzender', 1, $2)`,
      [LV_ID, DEV_USER]
    );
    await db().query(
      `INSERT INTO landesverband_recipe_notes (landesverband_id, skill_mention, note, updated_by)
         VALUES ($1, 'presse', 'Test-Vorgabe: immer mit Verweis auf die Insel schließen.', $2)
       ON CONFLICT (landesverband_id, skill_mention)
       DO UPDATE SET note = EXCLUDED.note, updated_at = now()`,
      [LV_ID, DEV_USER]
    );
    extras = '2 Sprecher*innen, Lage im Land, 1 Rezept-Notiz';
  }
  console.log(
    `seed ok: LV ${LV_ID}, Dev-Nutzer = LV-Admin + Mitglied, Projekt ${groupId}; ${extras}`
  );
}

async function main(): Promise<void> {
  guard();
  if (process.argv.includes('--reset')) await reset();
  else await seed();
}

main()
  .then(() => process.exit(0))
  .catch((error: unknown) => {
    console.error(error);
    process.exit(1);
  });
