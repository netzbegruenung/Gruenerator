/**
 * Which own domain serves which Website — held in memory per worker, refreshed every minute.
 *
 * The host gate asks this for every request that is not for SITES_HOST, including all app traffic
 * and any Host header a stranger makes up; a map lookup keeps that off the database. A new or
 * removed domain reaches the other workers within REFRESH_MS; the worker that made the change
 * refreshes at once. The TLS `ask` endpoint does not read this map, it asks the database.
 */
import { siteHostnameAlias } from '@gruenerator/contracts';

import { getPostgresInstance } from '../../database/services/PostgresService.js';
import { createIntervalWorker } from '../../utils/intervalWorker.js';

export interface CustomHost {
  /** The name the person entered; the alias redirects here. */
  hostname: string;
  handle: string;
}

const REFRESH_MS = 60 * 1000;

/** Active domains of live, published, unmoderated Websites whose project is not in the trash. */
export const ACTIVE_CUSTOM_HOSTS_SQL = `SELECT d.hostname, d.alias_active, s.subdomain
  FROM site_domains d
  JOIN user_sites s ON s.id = d.site_id
  WHERE d.status = 'active'
    AND s.deleted_at IS NULL
    AND s.is_published = true
    AND s.moderation = 'ok'
    AND s.published_snapshot IS NOT NULL
    AND (s.group_id IS NULL OR EXISTS (
      SELECT 1 FROM groups g WHERE g.id = s.group_id AND g.deleted_at IS NULL))`;

interface ActiveRow {
  hostname: string;
  alias_active: boolean;
  subdomain: string;
}

let byHost = new Map<string, CustomHost>();
let byHandle = new Map<string, string>();

export function setCustomHosts(rows: ActiveRow[]): void {
  const hosts = new Map<string, CustomHost>();
  const handles = new Map<string, string>();
  for (const row of rows) {
    const host: CustomHost = { hostname: row.hostname, handle: row.subdomain };
    hosts.set(row.hostname, host);
    if (row.alias_active) hosts.set(siteHostnameAlias(row.hostname), host);
    handles.set(row.subdomain, row.hostname);
  }
  byHost = hosts;
  byHandle = handles;
}

export async function refreshCustomHosts(): Promise<void> {
  setCustomHosts(await getPostgresInstance().query<ActiveRow>(ACTIVE_CUSTOM_HOSTS_SQL));
}

export function lookupCustomHost(hostname: string): CustomHost | null {
  return byHost.get(hostname) ?? null;
}

/** The own domain a Website answers on, so `grsites.de/<handle>` can send people there. */
export function customHostnameForHandle(handle: string): string | null {
  return byHandle.get(handle) ?? null;
}

const worker = createIntervalWorker({
  name: 'CustomSiteHosts',
  intervalMs: REFRESH_MS,
  initialDelayMs: 0,
  tick: refreshCustomHosts,
});

export function startCustomHostRefresh(): void {
  worker.start();
}
