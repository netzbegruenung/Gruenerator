/**
 * Filter eines eigenen Notebooks — das Gegenstück zu den Facetten einer
 * System-Sammlung (`collectionFacets.ts`), nur ohne Qdrant: die Chunks in
 * `documents` tragen keine NLP-Felder (die Anreicherung läuft nur über
 * System-Sammlungen, `ENRICHMENT_COLLECTIONS`), und `published_at` steht nur
 * an einem Teil. Belastbar sind die Postgres-Zeile (Typ, Gremium, Tags,
 * Dokumentdatum) und die Verknüpfung (Priorität) — daraus kommen Werte und
 * Auswahl.
 *
 * Ein unbekannter Filterschlüssel ist ein Fehler, nie ein stilles Übergehen:
 * sonst läse sich die ungefilterte Suche wie eine gefilterte.
 */
import { type NotebookSourcePriority } from '@gruenerator/contracts';

import { sortDateOf, sourceRowsFor, type NotebookSourceRow } from './notebookSources.js';

import type { NotebookQdrantHelper } from '../../database/services/NotebookQdrantHelper.js';
import type { PostgresService } from '../../database/services/PostgresService.js';

export const NOTEBOOK_KEYWORD_FIELDS = {
  source_type: 'Herkunft',
  document_type: 'Dokumenttyp',
  gremium: 'Gremium',
  tag: 'Tag',
  priority: 'Priorität',
} as const;
type KeywordField = keyof typeof NOTEBOOK_KEYWORD_FIELDS;

const DATE_KEYS = ['date_from', 'date_to'] as const;
export const NOTEBOOK_FILTER_KEYS: readonly string[] = [
  ...Object.keys(NOTEBOOK_KEYWORD_FIELDS),
  ...DATE_KEYS,
];

export interface NotebookDoc {
  row: NotebookSourceRow;
  priority: NotebookSourcePriority | null;
}

export interface NotebookFilterField {
  field: string;
  label: string;
  type: 'keyword' | 'date_range';
  values?: Array<{ value: string; count: number }>;
  min?: string;
  max?: string;
}

/** Die lebenden Quellen eines Notebooks samt Priorität. Ein Qdrant-Fehler wirft. */
export async function loadNotebookDocs(
  notebookId: string,
  deps: {
    helper: Pick<NotebookQdrantHelper, 'getCollectionDocuments'>;
    db: Pick<PostgresService, 'query'>;
  }
): Promise<NotebookDoc[]> {
  const links = await deps.helper.getCollectionDocuments(notebookId, { rethrow: true });
  const priority = new Map(links.map((l) => [l.document_id, l.priority]));
  const rows = await sourceRowsFor(
    deps.db,
    links.map((l) => l.document_id)
  );
  return rows.map((row) => ({ row, priority: priority.get(row.id) ?? null }));
}

function valuesOf(doc: NotebookDoc, field: KeywordField): string[] {
  const one = (v: string | null) => (v ? [v] : []);
  switch (field) {
    case 'source_type':
      return one(doc.row.sourceType);
    case 'document_type':
      return one(doc.row.documentType);
    case 'gremium':
      return one(doc.row.gremium);
    case 'tag':
      return doc.row.tags;
    case 'priority':
      return [doc.priority ?? 'normal'];
  }
}

/** Tag des Dokuments (Dokumentdatum, sonst Upload) als JJJJ-MM-TT. */
export function notebookDocDay(doc: NotebookDoc): string | null {
  return sortDateOf(doc.row)?.slice(0, 10) ?? null;
}

/** Belegte Werte je Feld mit Zahl der Quellen, dazu der Zeitraum. */
export function notebookFacets(docs: readonly NotebookDoc[]): NotebookFilterField[] {
  const fields: NotebookFilterField[] = [];
  for (const [field, label] of Object.entries(NOTEBOOK_KEYWORD_FIELDS) as Array<
    [KeywordField, string]
  >) {
    const counts = new Map<string, number>();
    for (const doc of docs) {
      for (const v of new Set(valuesOf(doc, field))) counts.set(v, (counts.get(v) ?? 0) + 1);
    }
    if (counts.size === 0) continue;
    // Eine Priorität, die alle teilen, filtert nichts.
    if (field === 'priority' && counts.size === 1) continue;
    const values = [...counts.entries()]
      .map(([value, count]) => ({ value, count }))
      .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value, 'de'));
    fields.push({ field, label, type: 'keyword', values });
  }
  const days = docs
    .map(notebookDocDay)
    .filter((d): d is string => d !== null)
    .sort();
  if (days.length > 0) {
    fields.push({
      field: 'date',
      label: 'Datum (Dokumentdatum, sonst Upload) — filtern mit date_from/date_to',
      type: 'date_range',
      min: days[0]!,
      max: days[days.length - 1]!,
    });
  }
  return fields;
}

const asList = (v: string | string[]): string[] => (Array.isArray(v) ? v : [v]);
const norm = (v: string) => v.toLocaleLowerCase('de');

/**
 * Die Quellen, die zu `filters` passen. Werte eines Feldes gelten als „eins
 * davon", Felder untereinander als „und". Quellen ohne Datum fallen bei einem
 * Datumsfilter weg.
 */
export function filterNotebookDocs(
  docs: readonly NotebookDoc[],
  filters: Record<string, string | string[]> | undefined
): NotebookDoc[] {
  if (!filters || Object.keys(filters).length === 0) return [...docs];
  const unknown = Object.keys(filters).filter((k) => !NOTEBOOK_FILTER_KEYS.includes(k));
  if (unknown.length > 0) {
    throw new Error(
      `Filter ${unknown.join(', ')} gibt es in Notebooks nicht. Möglich: ${NOTEBOOK_FILTER_KEYS.join(', ')} (Werte aus gruenerator_get_filters mit notebookId).`
    );
  }
  const from = typeof filters.date_from === 'string' ? filters.date_from : null;
  const to = typeof filters.date_to === 'string' ? filters.date_to : null;
  return docs.filter((doc) => {
    for (const field of Object.keys(NOTEBOOK_KEYWORD_FIELDS) as KeywordField[]) {
      const wanted = filters[field];
      if (wanted === undefined) continue;
      const have = new Set(valuesOf(doc, field).map(norm));
      if (!asList(wanted).some((w) => have.has(norm(w)))) return false;
    }
    if (from || to) {
      const day = notebookDocDay(doc);
      if (!day) return false;
      if (from && day < from) return false;
      if (to && day > to) return false;
    }
    return true;
  });
}
