import { stateElectionsResponseSchema } from '@gruenerator/contracts';
import { desc } from 'drizzle-orm';

import { monitorStateElections } from '../../database/schema/monitor.js';
import { getDrizzleInstance } from '../../database/services/DrizzleService.js';
import { createLogger } from '../../utils/logger.js';
import { getCachedJson, setCachedJson } from '../../utils/redis/jsonCache.js';

import type { StateElectionResult, StateElectionsData } from './types.js';

const log = createLogger('StateElections');

const CACHE_KEY = 'monitor:state-elections';
const CACHE_TTL = 24 * 60 * 60;

const SOURCE = 'GERDA: German Election Database (Heddesheimer, Hilbig, Sichart & Wiedemann, 2025)';
const CITATION =
  'Heddesheimer, V., Hilbig, H., Sichart, F. & Wiedemann, A. (2025). GERDA: German Election Database. Nature: Scientific Data, 12: 618.';
const ELECTION_TYPE = 'Landtagswahl';

/**
 * Latest Landtagswahl result per Bundesland (GERDA, vote-weighted to state level).
 * Read from the `monitor_state_elections` table seeded by
 * `scripts/seed-gerda-state-elections.ts`. Cached in Redis.
 */
export async function getStateElections(): Promise<StateElectionsData | null> {
  const cached = await getCachedJson(CACHE_KEY, stateElectionsResponseSchema);
  if (cached) {
    log.info('Cache hit');
    return cached;
  }

  let rows;
  try {
    rows = await getDrizzleInstance()
      .select()
      .from(monitorStateElections)
      .orderBy(desc(monitorStateElections.updated_at));
  } catch (error) {
    log.error(`DB read failed: ${error}`);
    return null;
  }

  if (rows.length === 0) {
    log.warn('No state-election rows — run scripts/seed-gerda-state-elections.ts');
    return null;
  }

  const states: Record<string, StateElectionResult> = {};
  let latest = '';
  for (const row of rows) {
    states[row.state_code] = {
      stateCode: row.state_code,
      stateName: row.state_name,
      politProId: row.polit_pro_id,
      short: row.short,
      electionYear: row.election_year,
      electionDate: row.election_date,
      turnout: row.turnout,
      results: row.results,
    };
    if (row.updated_at > latest) latest = row.updated_at;
  }

  const data: StateElectionsData = {
    source: SOURCE,
    citation: CITATION,
    electionType: ELECTION_TYPE,
    fetchedAt: latest || new Date().toISOString(),
    states,
  };

  await setCachedJson(CACHE_KEY, data, CACHE_TTL);

  return data;
}

/**
 * Resolve a free-text Bundesland query (name, short code or PolitPro id) to its
 * election result. Used by the AI Bundesland-lookup tool.
 */
export async function findStateElection(query: string): Promise<StateElectionResult | null> {
  const data = await getStateElections();
  if (!data) return null;

  const q = query.trim().toLowerCase();
  if (!q) return null;

  const all = Object.values(data.states);
  return (
    all.find((s) => s.stateName.toLowerCase() === q) ??
    all.find((s) => s.short.toLowerCase() === q || s.politProId === q) ??
    all.find(
      (s) => s.stateName.toLowerCase().includes(q) || q.includes(s.stateName.toLowerCase())
    ) ??
    null
  );
}
