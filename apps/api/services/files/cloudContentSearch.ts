/**
 * Stichwortsuche IN den Dateien einer Ablage, zur Laufzeit.
 *
 * Nextcloud hat eine eigene Volltextsuche, aber nur für angemeldete Konten —
 * über einen Freigabe-Link ist sie nicht erreichbar. Deshalb lädt diese Suche
 * die Dateien selbst, liest ihren Text ohne OCR (`searchableText`) und sucht
 * darin. Das kostet je Frage Downloads, darum die Deckel unten; was sie nicht
 * durchsucht hat, sagt das Ergebnis vollständig (`skipped`), damit „nichts
 * gefunden" nie „nichts da" heißt. Für große Ordner, in denen regelmäßig
 * gesucht wird, ist ein Notebook aus dem Ordner der richtige Weg (dort liegt
 * der Text einmal gelesen und mit OCR im Index).
 */
import { isSearchableName, needsOcrByName, searchableText } from './searchableText.js';

import type { CloudEntry, CloudFileProvider, CloudRoot } from './types.js';

/** So viele Dateien lädt eine Suche höchstens herunter. */
export const CONTENT_SEARCH_MAX_FILES = 50;
/** So viele Bytes zusammen. */
export const CONTENT_SEARCH_MAX_BYTES = 40 * 1024 * 1024;
/** Eine einzelne Datei darüber wird nicht geladen. */
export const CONTENT_SEARCH_MAX_FILE_BYTES = 15 * 1024 * 1024;
/** So viele Treffer gehen an das Modell. */
export const CONTENT_SEARCH_MAX_HITS = 20;
const DOWNLOAD_CONCURRENCY = 4;
const SNIPPETS_PER_FILE = 3;
const SNIPPET_RADIUS = 110;
const MAX_TERMS = 8;

export interface ContentSearchHit {
  path: string;
  name: string;
  /** Wie oft die Suchbegriffe zusammen im Text vorkommen. */
  occurrences: number;
  /** Auch (oder nur) der Dateiname enthält alle Begriffe. */
  nameMatch: boolean;
  snippets: string[];
}

export interface ContentSearchResult {
  terms: string[];
  hits: ContentSearchHit[];
  /** Dateien, deren Text gelesen wurde. */
  searched: number;
  skipped: {
    /** Über den Datei- oder Größendeckel hinaus, nicht geladen. */
    overLimit: number;
    /** Scans und Bilder: Text gäbe es nur über OCR. */
    needsOcr: string[];
    /** Download oder Auslesen schlug fehl. */
    unreadable: string[];
    /** Formate ohne Text (Videos, ZIPs …). */
    unsupported: number;
  };
  /** Der Ordnerdurchlauf hat Unterordner oder Dateien ausgelassen. */
  listingIncomplete: boolean;
}

/** Suchbegriffe: Wörter oder "Phrasen in Anführungszeichen", klein geschrieben. */
export function parseSearchTerms(query: string): string[] {
  const terms: string[] = [];
  for (const match of query.matchAll(/"([^"]+)"|„([^“"]+)[“"]|(\S+)/g)) {
    const term = (match[1] ?? match[2] ?? match[3] ?? '').trim().toLowerCase();
    if (term.length >= 2 && !terms.includes(term)) terms.push(term);
  }
  return terms.slice(0, MAX_TERMS);
}

function occurrencesOf(haystack: string, term: string): number[] {
  const positions: number[] = [];
  for (let at = haystack.indexOf(term); at !== -1; at = haystack.indexOf(term, at + term.length)) {
    positions.push(at);
  }
  return positions;
}

/**
 * Trifft ein Text, wenn ALLE Begriffe darin vorkommen (wie eine Suchmaschine:
 * mehr Wörter = engere Suche). Ausschnitte um das erste Vorkommen je Begriff.
 */
export function matchText(
  text: string,
  terms: string[]
): { occurrences: number; snippets: string[] } | null {
  const flat = text.replace(/\s+/g, ' ');
  const lower = flat.toLowerCase();
  const positions = terms.map((term) => occurrencesOf(lower, term));
  if (positions.some((p) => p.length === 0)) return null;

  const snippets: string[] = [];
  let coveredUntil = -1;
  const firsts = positions.map((p) => p[0]!).sort((a, b) => a - b);
  for (const at of firsts) {
    if (snippets.length >= SNIPPETS_PER_FILE) break;
    if (at <= coveredUntil) continue;
    const start = Math.max(0, at - SNIPPET_RADIUS);
    const end = Math.min(flat.length, at + SNIPPET_RADIUS);
    snippets.push(
      `${start > 0 ? '…' : ''}${flat.slice(start, end).trim()}${end < flat.length ? '…' : ''}`
    );
    coveredUntil = end;
  }
  return { occurrences: positions.reduce((sum, p) => sum + p.length, 0), snippets };
}

/** In Gruppen zu `size` gleichzeitig, Ergebnis in Eingangsreihenfolge. */
async function inBatches<T, R>(
  items: T[],
  size: number,
  fn: (item: T) => Promise<R>
): Promise<R[]> {
  const out: R[] = [];
  for (let i = 0; i < items.length; i += size) {
    out.push(...(await Promise.all(items.slice(i, i + size).map(fn))));
  }
  return out;
}

export async function searchCloudContents(opts: {
  provider: CloudFileProvider;
  root: CloudRoot;
  path: string;
  query: string;
  extensions?: string[];
}): Promise<ContentSearchResult> {
  const terms = parseSearchTerms(opts.query);
  const listing = await opts.provider.list(opts.root, opts.path, { recursive: true });
  const extensions = opts.extensions?.map((e) =>
    e.startsWith('.') ? e.toLowerCase() : `.${e.toLowerCase()}`
  );

  const skipped: ContentSearchResult['skipped'] = {
    overLimit: 0,
    needsOcr: [],
    unreadable: [],
    unsupported: 0,
  };
  const nameHits: ContentSearchHit[] = [];
  const candidates: CloudEntry[] = [];

  for (const entry of listing.entries) {
    if (entry.isDirectory) continue;
    const lowerName = entry.name.toLowerCase();
    if (extensions?.length && !extensions.some((ext) => lowerName.endsWith(ext))) continue;
    const nameMatch = terms.every((t) => lowerName.includes(t));
    if (isSearchableName(entry.name)) {
      candidates.push(entry);
    } else {
      if (needsOcrByName(entry.name)) skipped.needsOcr.push(entry.path);
      else skipped.unsupported++;
      if (nameMatch) {
        nameHits.push({
          path: entry.path,
          name: entry.name,
          occurrences: 0,
          nameMatch,
          snippets: [],
        });
      }
    }
  }

  // Neueste zuerst: wer sucht, meint meist das Aktuelle, und der Deckel soll
  // das Alte abschneiden, nicht das Neue.
  candidates.sort((a, b) => (b.lastModified?.getTime() ?? 0) - (a.lastModified?.getTime() ?? 0));
  const chosen: CloudEntry[] = [];
  let bytes = 0;
  for (const entry of candidates) {
    const size = entry.size ?? 0;
    if (
      chosen.length >= CONTENT_SEARCH_MAX_FILES ||
      size > CONTENT_SEARCH_MAX_FILE_BYTES ||
      bytes + size > CONTENT_SEARCH_MAX_BYTES
    ) {
      skipped.overLimit++;
      continue;
    }
    bytes += size;
    chosen.push(entry);
  }

  const results = await inBatches(chosen, DOWNLOAD_CONCURRENCY, async (entry) => {
    const nameMatch = terms.every((t) => entry.name.toLowerCase().includes(t));
    try {
      const download = await opts.provider.read(opts.root, entry.path);
      const extracted = await searchableText(download.name ?? entry.name, download.buffer);
      if (extracted.kind === 'needs_ocr') skipped.needsOcr.push(entry.path);
      if (extracted.kind === 'unreadable') skipped.unreadable.push(entry.path);
      const match = extracted.kind === 'text' ? matchText(extracted.text, terms) : null;
      if (!match && !nameMatch) return { hit: null, searched: extracted.kind === 'text' };
      return {
        hit: {
          path: entry.path,
          name: entry.name,
          occurrences: match?.occurrences ?? 0,
          nameMatch,
          snippets: match?.snippets ?? [],
        },
        searched: extracted.kind === 'text',
      };
    } catch {
      skipped.unreadable.push(entry.path);
      return {
        hit: nameMatch
          ? { path: entry.path, name: entry.name, occurrences: 0, nameMatch, snippets: [] }
          : null,
        searched: false,
      };
    }
  });

  const hits = [...results.flatMap((r) => (r.hit ? [r.hit] : [])), ...nameHits].sort(
    (a, b) => b.occurrences - a.occurrences || Number(b.nameMatch) - Number(a.nameMatch)
  );

  return {
    terms,
    hits: hits.slice(0, CONTENT_SEARCH_MAX_HITS),
    searched: results.filter((r) => r.searched).length,
    skipped,
    listingIncomplete: listing.depthLimited || listing.truncated,
  };
}
