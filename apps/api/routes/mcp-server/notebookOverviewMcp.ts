/**
 * `notebooks action="overview"` — was in einem Notebook steckt, ohne Modell:
 * Umfang, Zeitraum, Themen, Personen, häufige Begriffe und die neuesten
 * Quellen. Ein externer Client plant damit seine Suche (welche Filter, welcher
 * Zeitraum), statt blind zu suchen.
 *
 * System-Sammlungen lesen die Übersicht der Notebook-Seite
 * (`getNotebookOverview`, dieselbe Rechnung und derselbe Cache). Eigene
 * Notebooks haben keine NLP-Felder (`notebookFacets.ts`), dort zählt die
 * Übersicht die Felder der Quellen.
 */
import {
  loadNotebookDocs,
  notebookDocDay,
  notebookFacets,
  type NotebookDoc,
} from '../../services/notebook/notebookFacets.js';
import { getNotebookOverview } from '../../services/notebook/notebookOverviewService.js';

import type { SystemCollectionConfig } from '../../config/systemCollectionsConfig.js';
import type { NotebookQdrantHelper } from '../../database/services/NotebookQdrantHelper.js';
import type { PostgresService } from '../../database/services/PostgresService.js';

const LIST_MAX = 12;
const NEWEST = 10;

const join = (items: string[]) => items.slice(0, LIST_MAX).join(', ');

export async function systemOverviewText(config: SystemCollectionConfig): Promise<string> {
  const o = await getNotebookOverview(config.id);
  if (!o) {
    return `Für „${config.name}" gibt es keine Übersicht (externe Quelle oder noch nicht berechnet). Filterwerte: gruenerator_get_filters.`;
  }
  const t = o.totals;
  const lines = [
    `# ${config.name} (${config.key}) — Übersicht`,
    `${t.documents} Dokumente, ${t.firstPublished?.slice(0, 10) ?? '?'} bis ${t.lastPublished?.slice(0, 10) ?? '?'}; letzte 30 Tage ${t.last30Days} (davor ${t.previous30Days})${t.undated ? `; ohne Datum ${t.undated}` : ''}.`,
  ];
  if (o.topics.length) {
    lines.push(
      `Themen (filters.themes): ${join(o.topics.map((x) => `${x.topic} ${Math.round(x.share * 100)} %${x.trend ? ` (${x.trend})` : ''}`))}`
    );
  }
  if (o.persons.length) {
    lines.push(
      `Personen (filters.persons): ${join(o.persons.map((p) => `${p.person} (${p.count})`))}`
    );
  }
  if (o.contentTypes.length) {
    lines.push(`Typen: ${join(o.contentTypes.map((c) => `${c.value} (${c.count})`))}`);
  }
  if (o.terms?.words.length) {
    lines.push(`Häufige Begriffe: ${join(o.terms.words.map((w) => `${w.word} (${w.count})`))}`);
  }
  if (o.terms?.rising.length) {
    lines.push(`Im Kommen (90 Tage): ${join(o.terms.rising.map((w) => w.word))}`);
  }
  const months = o.monthly.slice(-6);
  if (months.length) {
    lines.push(`Monate: ${months.map((m) => `${m.month} ${m.count}`).join(', ')}`);
  }
  if (o.recent.length) {
    lines.push('', 'Neueste:');
    for (const d of o.recent.slice(0, NEWEST)) {
      lines.push(`- ${d.publishedAt?.slice(0, 10) ?? '—'} ${d.title}${d.url ? ` — ${d.url}` : ''}`);
    }
  }
  lines.push(
    '',
    'Suchen: gruenerator_search mit collections und filters (Werte aus gruenerator_get_filters).'
  );
  return lines.join('\n');
}

export function ownOverviewText(name: string, id: string, docs: readonly NotebookDoc[]): string {
  if (docs.length === 0) return `„${name}" enthält keine Quellen.`;
  const lines = [`# ${name} — Übersicht`, `${docs.length} Quellen.`];
  for (const f of notebookFacets(docs)) {
    if (f.type === 'date_range') {
      lines.push(`Zeitraum (date_from/date_to): ${f.min} bis ${f.max}`);
    } else if (f.values) {
      lines.push(
        `${f.label} (filters.${f.field}): ${join(f.values.map((v) => `${v.value} (${v.count})`))}`
      );
    }
  }
  const newest = [...docs]
    .map((d) => ({ d, day: notebookDocDay(d) }))
    .sort((a, b) => (b.day ?? '').localeCompare(a.day ?? ''))
    .slice(0, NEWEST);
  lines.push('', 'Neueste:');
  for (const { d, day } of newest) {
    lines.push(`- ${day ?? '—'} ${d.row.title} (sourceId ${d.row.id})`);
  }
  lines.push(
    '',
    `Suchen: gruenerator_search mit notebookIds ["${id}"] und filters; lesen: notebook_quellen action="read".`
  );
  return lines.join('\n');
}

export async function loadOwnOverview(
  id: string,
  name: string,
  deps: {
    helper: Pick<NotebookQdrantHelper, 'getCollectionDocuments'>;
    db: Pick<PostgresService, 'query'>;
  }
): Promise<string> {
  return ownOverviewText(name, id, await loadNotebookDocs(id, deps));
}
