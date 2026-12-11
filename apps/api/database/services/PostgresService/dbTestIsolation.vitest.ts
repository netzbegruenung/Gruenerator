/**
 * `migrations.db.vitest.ts` baut das Schema auf der geteilten Test-Datenbank
 * (`MIGRATIONS_TEST_DATABASE_URL`) von null auf und verlangt sie leer. Jeder
 * andere `*.db.vitest.ts`, der dort `runMigrations` ruft, macht ihn rot — aber
 * nur, wenn vitest beide Dateien in denselben Shard legt und den anderen zuerst
 * fährt (#6498). Deshalb legt jeder migrierende DB-Test eine eigene Datenbank an
 * (`CREATE DATABASE` in `beforeAll`, Vorbild `threadsCreateTeamChat.db.vitest.ts`).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

const apiRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const SHARED_DB_OWNER = 'database/services/PostgresService/migrations.db.vitest.ts';

function dbTestFiles(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === 'dist') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) dbTestFiles(full, out);
    else if (entry.name.endsWith('.db.vitest.ts')) out.push(full);
  }
  return out;
}

describe('DB-Tests migrieren nie die geteilte Test-Datenbank', () => {
  it('jeder runMigrations-Aufrufer außer migrations.db.vitest.ts legt eine eigene Datenbank an', () => {
    const offenders = dbTestFiles(apiRoot)
      .map((file) => path.relative(apiRoot, file).split(path.sep).join('/'))
      .filter((rel) => rel !== SHARED_DB_OWNER)
      .filter((rel) => {
        const source = fs.readFileSync(path.join(apiRoot, rel), 'utf8');
        return source.includes('runMigrations(') && !source.includes('CREATE DATABASE');
      });
    expect(offenders).toEqual([]);
  });

  it('kennt die Ausnahme noch', () => {
    expect(fs.existsSync(path.join(apiRoot, SHARED_DB_OWNER))).toBe(true);
  });
});
