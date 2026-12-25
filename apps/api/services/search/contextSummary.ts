/**
 * Der Quellenblock, den das Notebook-Modell liest: heutiges Datum voran, dann
 * je Referenz Nummer, Sammlung, Quellendatum, Titel und Text.
 *
 * Eine Funktion für beide Aufrufer. Vorher baute `_buildStreamingContext` den
 * Block mit Datum und `rerankNotebookResults` einen zweiten ohne — und der
 * zweite ersetzte den ersten in jeder Stufe (#3124), während der Prompt
 * weiter verlangte, neuere Quellen zu bevorzugen.
 */
import { type NotebookSourcePriority } from '@gruenerator/contracts';

import { formatDe } from './recency.js';
import { sourceTextForPrompt } from './SearchResultProcessor.js';

import type { ReferenceData, ReferencesMap } from './types.js';

/**
 * Das Datums-Etikett einer Quelle im Prompt. Eine reine Upload-Zeit heisst
 * "hochgeladen" — als "Datum" las das Modell sie als Beschluss- oder
 * Erscheinungsdatum des Dokuments.
 */
export function sourceDatePart(
  ref: Pick<ReferenceData, 'date' | 'date_precision' | 'uploaded_at'>
): string {
  const dateLabel = formatDe(ref.date, ref.date_precision ?? null);
  if (dateLabel) return `(Datum: ${dateLabel}) `;
  const uploadLabel = formatDe(ref.uploaded_at);
  return uploadLabel ? `(hochgeladen: ${uploadLabel}) ` : '';
}

/**
 * Die Markierung einer priorisierten Quelle, vor dem Titel — im Etikett,
 * nicht im zitierfähigen Text, damit sie nie in `cited_text` landet.
 */
export function sourcePriorityPart(ref: {
  priority?: NotebookSourcePriority | null | undefined;
}): string {
  if (ref.priority === 'high') return '[maßgeblich] ';
  if (ref.priority === 'low') return '[nachrangig] ';
  return '';
}

/** Regel zu den Markierungen; steht nur im Prompt, wenn eine Quelle markiert ist. */
export const PRIORITY_RULE =
  'Als [maßgeblich] markierte Quellen gehen bei Widersprüchen vor und werden zuerst zitiert; [nachrangig] markierte nur ergänzend.';

export function hasMarkedSources(
  refs: Iterable<{ priority?: NotebookSourcePriority | null | undefined }>
): boolean {
  for (const ref of refs) if (sourcePriorityPart(ref)) return true;
  return false;
}

/** Hängt {@link PRIORITY_RULE} an, wenn mindestens eine Quelle markiert ist. */
export function withPriorityRule(
  systemPrompt: string,
  refs: Iterable<{ priority?: NotebookSourcePriority | null | undefined }>
): string {
  return hasMarkedSources(refs) ? `${systemPrompt}\n\n${PRIORITY_RULE}` : systemPrompt;
}

export function buildContextSummary(referencesMap: ReferencesMap, now: Date = new Date()): string {
  const today = now.toLocaleDateString('de-DE', { day: 'numeric', month: 'long', year: 'numeric' });
  const lines = Object.keys(referencesMap).map((id) => {
    const ref = referencesMap[id];
    const collectionTag = ref.collection_name ? `[${ref.collection_name}] ` : '';
    return `${id}. ${collectionTag}${sourceDatePart(ref)}${sourcePriorityPart(ref)}${ref.title} — "${sourceTextForPrompt(ref)}"`;
  });
  return `Heutiges Datum: ${today}\n\n${lines.join('\n')}`;
}
