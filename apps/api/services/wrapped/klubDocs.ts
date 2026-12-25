/**
 * The Grüner Klub im Parlament for Österreich's Wrapped story: the motions the
 * Greens brought into the Nationalrat (alone or with other parties), read from
 * the parliament's open data (CC BY 4.0) and shaped like notebook head chunks,
 * so the story is built by the same `buildLvWrapped` as every Landesverband.
 *
 * Not OTS: the Klub publishes its press releases only there, and APA reserves
 * text and data mining for the whole site (`/tdmrep.json`, `tdm-reservation: 1`).
 */
import { type TopicCategory } from '@gruenerator/contracts';

import { gpRoman, jsonList } from '../landtag/nationalrat/documents.js';
import { getNationalratApi, type NrRow } from '../landtag/nationalrat/filterApi.js';
import { CURRENT_GP } from '../landtag/nationalrat/find.js';
import { type HeadDoc, type PublishedWindow } from '../notebook/notebookOverviewService.js';

const GREENS = 'GRÜNE';
export const KLUB_SOURCE_NAME = 'Grüner Klub im Parlament';

/** The parliament's subject areas (`THEMEN`, closed list) on the topics of the notebooks. */
const THEME_TOPICS: Record<string, TopicCategory> = {
  Arbeit: 'arbeit',
  Außenpolitik: 'europa',
  Bildung: 'bildung',
  'Budget und Finanzen': 'finanzen',
  'Europäische Union': 'europa',
  'Familie und Generationen': 'soziales',
  'Frauen und Gleichbehandlung': 'gleichstellung',
  'Gesundheit und Ernährung': 'gesundheit',
  'Information und Medien': 'digital',
  'Inneres und Recht': 'justiz',
  'Innovation, Technologie und Forschung': 'digital',
  'Klima, Umwelt und Energie': 'klima',
  Kultur: 'kultur',
  'Land- und Forstwirtschaft': 'landwirtschaft',
  Landesverteidigung: 'sicherheit',
  'Parlament und Demokratie': 'demokratie',
  Soziales: 'soziales',
  Sport: 'kultur',
  'Verkehr und Infrastruktur': 'mobilitaet',
  Wirtschaft: 'wirtschaft',
};

/**
 * Areas the parliament adds to almost any motion (a motion on rail tickets is
 * also "Inneres und Recht"); they count only when nothing more specific is set.
 */
const CATCH_ALL = new Set(['Inneres und Recht', 'Parlament und Demokratie']);

export function klubTopic(themes: readonly string[]): TopicCategory | null {
  const specific = themes.find((t) => THEME_TOPICS[t] && !CATCH_ALL.has(t));
  const theme = specific ?? themes.find((t) => THEME_TOPICS[t]);
  return theme ? (THEME_TOPICS[theme] ?? null) : null;
}

const str = (v: unknown): string => (typeof v === 'string' ? v : '');

/** Person id → "Meri Disoski" for everyone who ever sat for the Greens. */
export function greenNames(rows: readonly NrRow[]): Map<string, string> {
  const names = new Map<string, string>();
  for (const row of rows) {
    const attr = (row.Attribute ?? {}) as { uri?: unknown; frak?: unknown };
    const id = /^\/person\/(\d+)$/.exec(str(attr.uri))?.[1];
    const frak = Array.isArray(attr.frak) ? attr.frak : [];
    const name = `${str(row.vorname)} ${str(row.nachname)}`.trim();
    if (id && name && frak.includes(GREENS)) names.set(id, name);
  }
  return names;
}

/** "20261015" → "2026-10-15T00:00:00+00:00" when inside the window, else `null`. */
function dayIn(sort: unknown, window: PublishedWindow): string | null {
  const m = /^(\d{4})(\d{2})(\d{2})$/.exec(str(sort));
  if (!m) return null;
  const day = `${m[1]}-${m[2]}-${m[3]}`;
  return day >= window.from.slice(0, 10) && day < window.to.slice(0, 10)
    ? `${day}T00:00:00+00:00`
    : null;
}

export function klubHeadDocs(
  items: readonly NrRow[],
  names: ReadonlyMap<string, string>,
  window: PublishedWindow
): HeadDoc[] {
  const docs: HeadDoc[] = [];
  for (const row of items) {
    if (!jsonList(row.Fraktionen).includes(GREENS)) continue;
    const publishedAt = dayIn(row.DATUMSORT, window);
    const id = str(row.HIS_URL);
    if (!publishedAt || !id) continue;
    docs.push({
      id,
      publishedAt,
      primaryTopic: klubTopic(jsonList(row.THEMEN)),
      // On a joint motion `Personen` names every party's movers: only the Greens count.
      persons: jsonList(row.Personen).flatMap((p) => names.get(p) ?? []),
      // The parliament's keywords are index terms ("Bundesregierung III. Sonstiges"),
      // not words the Klub wrote.
      keywords: [],
      contentType: 'antrag',
      contentTypeLabel: str(row.DOKTYP_LANG) || null,
      sourceId: 'gruener-klub',
      sourceName: KLUB_SOURCE_NAME,
      sourceType: 'fraktion',
      datePrecision: null,
    });
  }
  return docs;
}

/** The Klub's motions inside the edition window; throws when parliament does not answer. */
export async function loadKlubDocs(window: PublishedWindow): Promise<HeadDoc[]> {
  const api = getNationalratApi();
  const [items, persons] = await Promise.all([
    api.gegenstaende(gpRoman(CURRENT_GP)),
    api.personen(),
  ]);
  return klubHeadDocs(items, greenNames(persons), window);
}
