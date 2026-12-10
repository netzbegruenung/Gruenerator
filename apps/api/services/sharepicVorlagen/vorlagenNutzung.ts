/**
 * Which Vorlagen are used: an anonymous per-day tally (`vorlage_usage_daily`)
 * for the instance-admin statistics. See
 * packages/contracts/src/schemas/vorlagenNutzung.ts for what is counted.
 *
 * Anonymity: a count is (day, art, vorlage id). No caller passes a user id in,
 * and nothing here stores one. A user Vorlage is counted under its id only
 * while it is public — the same rule as the marketplace gallery
 * (services/templates/galleryTemplates.ts) — anything else becomes `privat`
 * with an empty id. The admin view resolves titles at read time under the same
 * rule, so a Vorlage made private later shows no title either.
 *
 * Counting is a side matter: `recordVorlageNutzung` never throws, a failed
 * count is a warning and the Vorlage is applied all the same.
 */
import { type VorlageNutzungArt, type VorlageNutzungItem } from '@gruenerator/contracts';
import { DECK_STIL_IDS } from '@gruenerator/contracts/slides';

import { getPostgresInstance } from '../../database/services/PostgresService.js';
import { createLogger } from '../../utils/logger.js';

import {
  getCanvasVorlage,
  getPrintVorlage,
  getSharepicBlock,
  getSharepicSeite,
  getSharepicVorlage,
  listFolienVorlagen,
} from './catalog.js';

const log = createLogger('vorlagenNutzung');

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type CatalogArt = Exclude<VorlageNutzungArt, 'folie' | 'nutzer' | 'privat'>;
type CatalogEntry = { titel: string; locale: 'de-DE' | 'de-AT' } | null;

function catalogEntry(art: CatalogArt, id: string): CatalogEntry {
  switch (art) {
    case 'sharepic':
      return getSharepicVorlage(id);
    case 'seite':
      return getSharepicSeite(id);
    case 'canvas':
      return getCanvasVorlage(id);
    case 'print':
      return getPrintVorlage(id);
    case 'block':
      return getSharepicBlock(id);
  }
}

const isCatalogArt = (art: VorlageNutzungArt): art is CatalogArt =>
  art !== 'folie' && art !== 'nutzer' && art !== 'privat';

// Both statements below spell the rule out in full (not as a shared fragment):
// the trash scanner and sqlPrepare.db.vitest.ts read only whole literals.
async function isPublicUserTemplate(id: string): Promise<boolean> {
  if (!UUID_RE.test(id)) return false;
  const row = await getPostgresInstance().queryOne<{ id: string }>(
    `SELECT id::text AS id FROM user_templates
      WHERE id = $1::uuid AND deleted_at IS NULL AND is_private = false
        AND status = 'published' AND moderation = 'ok'`,
    [id]
  );
  return row !== null;
}

/** The (art, id) a use is stored under, or null when the id names nothing of that art. */
async function normalize(
  art: VorlageNutzungArt,
  id: string
): Promise<{ art: VorlageNutzungArt; id: string } | null> {
  if (art === 'privat') return { art, id: '' };
  if (art === 'nutzer') {
    return (await isPublicUserTemplate(id)) ? { art, id } : { art: 'privat', id: '' };
  }
  if (art === 'folie')
    return (DECK_STIL_IDS as readonly string[]).includes(id) ? { art, id } : null;
  return catalogEntry(art, id) ? { art, id } : null;
}

/** Counts one use. Returns whether it counted; never throws. */
export async function recordVorlageNutzung(art: VorlageNutzungArt, id: string): Promise<boolean> {
  try {
    const use = await normalize(art, id);
    if (!use) {
      log.warn(`[vorlagenNutzung] unknown ${art} Vorlage "${id}" — not counted`);
      return false;
    }
    await getPostgresInstance().query(
      `INSERT INTO vorlage_usage_daily AS t (day, art, vorlage_id, count)
       VALUES ((now() AT TIME ZONE 'Europe/Berlin')::date, $1, $2, 1)
       ON CONFLICT (day, art, vorlage_id) DO UPDATE SET count = t.count + 1`,
      [use.art, use.id]
    );
    return true;
  } catch (error) {
    log.warn(`[vorlagenNutzung] counting ${art} "${id}" failed:`, error);
    return false;
  }
}

function folieTitel(stil: string): string | null {
  const named = [...listFolienVorlagen('de-DE'), ...listFolienVorlagen('de-AT')].find(
    (v) => v.stil === stil
  );
  return named?.titel ?? null;
}

/** The first day with a count, or null. */
export async function firstVorlagenNutzungDay(): Promise<string | null> {
  const row = await getPostgresInstance().queryOne<{ day: string | null }>(
    `SELECT to_char(min(day), 'YYYY-MM-DD') AS day FROM vorlage_usage_daily`
  );
  return row?.day ?? null;
}

/** Uses per Vorlage in the window (inclusive days), most used first. */
export async function getVorlagenNutzung(from: string, to: string): Promise<VorlageNutzungItem[]> {
  const db = getPostgresInstance();
  const rows = await db.query<{ art: VorlageNutzungArt; vorlage_id: string; count: number }>(
    `SELECT art, vorlage_id, sum(count)::int AS count
       FROM vorlage_usage_daily
      WHERE day >= $1::date AND day <= $2::date
      GROUP BY art, vorlage_id
      ORDER BY count DESC, art, vorlage_id`,
    [from, to]
  );

  const userIds = rows.filter((r) => r.art === 'nutzer').map((r) => r.vorlage_id);
  const userTitles = new Map<string, string>();
  if (userIds.length > 0) {
    const titled = await db.query<{ id: string; title: string }>(
      `SELECT id::text AS id, title FROM user_templates
        WHERE id::text = ANY($1::text[]) AND deleted_at IS NULL AND is_private = false
          AND status = 'published' AND moderation = 'ok'`,
      [userIds]
    );
    for (const t of titled) userTitles.set(t.id, t.title);
  }

  return rows.map((r) => {
    const base = { art: r.art, id: r.vorlage_id, count: r.count };
    if (isCatalogArt(r.art)) {
      const entry = catalogEntry(r.art, r.vorlage_id);
      return { ...base, titel: entry?.titel ?? null, locale: entry?.locale ?? null };
    }
    if (r.art === 'folie') return { ...base, titel: folieTitel(r.vorlage_id), locale: null };
    if (r.art === 'nutzer')
      return { ...base, titel: userTitles.get(r.vorlage_id) ?? null, locale: null };
    return { ...base, titel: null, locale: null };
  });
}
