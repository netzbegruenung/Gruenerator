/**
 * Wie weit das Sammeln der Sherpa-IDs ist (siehe `config/sherpaIdSync.ts`).
 *
 * Gezählt werden Profile mit einer Grünes-Netz-Verknüpfung in `ba_accounts`.
 * „Aktiv" heißt: in den letzten 365 Tagen angemeldet (`last_login`). Wer aktiv
 * ist und noch keine Sherpa-ID hat, müsste nach der Umstellung einmal per Mail
 * bestätigen — diese Zahl soll bis zur Umstellung gegen 0 gehen. Dubletten
 * (eine Sherpa-ID an mehreren Profilen) müssen vor der Umstellung geklärt sein,
 * sonst weiß der Broker nicht, welches Konto gemeint ist.
 */
import { type InstanceAdminSherpaIdCoverage } from '@gruenerator/contracts';

import { SHERPA_ID_PROVIDER } from '../../config/sherpaIdSync.js';
import { getPostgresInstance } from '../../database/services/PostgresService.js';

interface CoverageRow {
  accounts: number;
  with_sherpa_id: number;
  active: number;
  active_with_sherpa_id: number;
}

export async function getSherpaIdCoverage(): Promise<InstanceAdminSherpaIdCoverage> {
  const db = getPostgresInstance();

  const counts = await db.queryOne<CoverageRow>(
    `SELECT
       COUNT(*)::int AS accounts,
       COUNT(p.sherpa_id)::int AS with_sherpa_id,
       COUNT(*) FILTER (WHERE p.last_login >= now() - interval '365 days')::int AS active,
       COUNT(p.sherpa_id) FILTER (WHERE p.last_login >= now() - interval '365 days')::int AS active_with_sherpa_id
     FROM profiles p
     WHERE EXISTS (
       SELECT 1 FROM ba_accounts a WHERE a.user_id = p.id AND a.provider_id = $1
     )`,
    [SHERPA_ID_PROVIDER]
  );

  const duplicates = await db.queryOne<{ duplicate_sherpa_ids: number }>(
    `SELECT COUNT(*)::int AS duplicate_sherpa_ids
     FROM (
       SELECT sherpa_id FROM profiles WHERE sherpa_id IS NOT NULL GROUP BY sherpa_id HAVING COUNT(*) > 1
     ) d`
  );

  return {
    accounts: counts?.accounts ?? 0,
    withSherpaId: counts?.with_sherpa_id ?? 0,
    active: counts?.active ?? 0,
    activeWithSherpaId: counts?.active_with_sherpa_id ?? 0,
    duplicateSherpaIds: duplicates?.duplicate_sherpa_ids ?? 0,
  };
}
