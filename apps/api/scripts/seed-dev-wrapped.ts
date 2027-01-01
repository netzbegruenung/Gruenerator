/**
 * Musterdaten für Grünerator Wrapped — NUR lokal.
 *
 * Schreibt die erfundenen Stories aus `services/wrapped/devFixture.ts` als
 * veröffentlichte Stände in `wrapped_snapshots` und gibt dem Dev-Bypass-Nutzer
 * ein paar Nutzungstage ab dem 24.07.2026, damit „Dein Jahr“ Zahlen zeigt.
 *
 *   cd apps/api
 *   npx tsx --conditions=development scripts/seed-dev-wrapped.ts            # Stories veröffentlicht
 *   npx tsx --conditions=development scripts/seed-dev-wrapped.ts --draft    # nur als Entwurf (?preview=1)
 *   npx tsx --conditions=development scripts/seed-dev-wrapped.ts --reset    # alles wieder weg
 */
import 'dotenv/config';

import { WRAPPED_EDITION } from '@gruenerator/contracts';

import { getPostgresInstance } from '../database/services/PostgresService.js';
import { DEV_LV_STORIES, DEV_PLATFORM } from '../services/wrapped/devFixture.js';
import { PLATFORM_REF } from '../services/wrapped/snapshotStore.js';

const DEV_USER = '00000000-0000-4000-a000-000000000001';

/** Seeded usage rows, keyed so `--reset` deletes exactly these. */
const USAGE_ROWS = [
  { day: '2026-08-04', feature: 'chat', requests: 41 },
  { day: '2026-08-05', feature: 'sharepic', requests: 12 },
  { day: '2026-09-17', feature: 'chat', requests: 63 },
  { day: '2026-09-18', feature: 'notebook', requests: 22 },
  { day: '2026-10-02', feature: 'docs', requests: 9 },
  { day: '2026-11-12', feature: 'chat', requests: 37 },
] as const;
const USAGE_PROVIDER = 'mistral';
const USAGE_MODEL = 'mistral-medium-latest';

function guard(): void {
  if (process.env.NODE_ENV === 'production')
    throw new Error('Refusing to seed: NODE_ENV=production');
  const host = process.env.POSTGRES_HOST ?? 'localhost';
  if (!['localhost', '127.0.0.1', '::1', 'postgres'].includes(host))
    throw new Error(`Refusing to seed: POSTGRES_HOST=${host} is not local`);
}

async function main(): Promise<void> {
  guard();
  const db = getPostgresInstance();
  await db.init();
  const refs = [PLATFORM_REF, ...DEV_LV_STORIES.map((s) => s.lvId)];

  await db.query('DELETE FROM wrapped_snapshots WHERE edition = $1 AND ref = ANY($2::text[])', [
    WRAPPED_EDITION.id,
    refs,
  ]);
  for (const row of USAGE_ROWS) {
    await db.query(
      `DELETE FROM user_usage_daily
        WHERE user_id = $1 AND day = $2 AND feature = $3 AND provider = $4 AND model = $5 AND unit = 'tokens'`,
      [DEV_USER, row.day, row.feature, USAGE_PROVIDER, USAGE_MODEL]
    );
  }
  if (process.argv.includes('--reset')) {
    console.log('Wrapped-Musterdaten entfernt.');
    return;
  }

  const published = process.argv.includes('--draft') ? null : new Date().toISOString();
  const stories: Array<[string, unknown]> = [
    [PLATFORM_REF, DEV_PLATFORM],
    ...DEV_LV_STORIES.map((s): [string, unknown] => [s.lvId, s]),
  ];
  for (const [ref, payload] of stories) {
    await db.query(
      `INSERT INTO wrapped_snapshots (edition, ref, payload, published_at)
       VALUES ($1, $2, $3::jsonb, $4::timestamptz)`,
      [WRAPPED_EDITION.id, ref, JSON.stringify(payload), published]
    );
  }
  for (const row of USAGE_ROWS) {
    await db.query(
      `INSERT INTO user_usage_daily (user_id, day, feature, provider, model, unit, requests, input_tokens, output_tokens)
       VALUES ($1, $2, $3, $4, $5, 'tokens', $6, $7, $8)`,
      [
        DEV_USER,
        row.day,
        row.feature,
        USAGE_PROVIDER,
        USAGE_MODEL,
        row.requests,
        row.requests * 3000,
        row.requests * 400,
      ]
    );
  }
  console.log(
    `Wrapped-Musterdaten ${published ? 'veröffentlicht' : 'als Entwurf'}: ${refs.join(', ')}; ${USAGE_ROWS.length} Nutzungstage.`
  );
}

main()
  .then(() => process.exit(0))
  .catch((error: unknown) => {
    console.error(error);
    process.exit(1);
  });
