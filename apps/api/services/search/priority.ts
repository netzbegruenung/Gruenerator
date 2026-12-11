/**
 * Prioritätsbonus der Notebook-Quellen. Additiv wie der Aktualitätsbonus
 * (recency.ts) und wie er NUR in der Sortierung: der Schnitt läuft weiter auf
 * `dense_similarity ?? similarity`, eine hohe Stufe rettet also keine Quelle,
 * die nicht ohnehin qualifiziert.
 *
 * Die Werte sind klein, weil dichte Werte eng liegen (die ersten 15 Treffer
 * innerhalb von 0,024, gemessen für sourceTier.ts, #4307). Asymmetrisch:
 * Hoch soll klar vorne liegen, Niedrig nur nach hinten rücken, nicht
 * faktisch verschwinden.
 */

import { type NotebookSourcePriority } from '@gruenerator/contracts';

export const PRIORITY_BOOST_HIGH = 0.02;
export const PRIORITY_BOOST_LOW = -0.01;

export function priorityBoost(priority: NotebookSourcePriority | null | undefined): number {
  if (priority === 'high') return PRIORITY_BOOST_HIGH;
  if (priority === 'low') return PRIORITY_BOOST_LOW;
  return 0;
}
