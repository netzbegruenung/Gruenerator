/**
 * Ende einer wiederkehrenden Aufgabe (`recurring_tasks.ends_at`). Reine
 * Funktionen über `computeNextRun`, damit Claim, Anlegen und Lauf dieselbe
 * Antwort geben: „passt noch ein Lauf vor das Ende?".
 */
import { type ScheduleRecurrence } from '@gruenerator/contracts';

import { computeNextRun } from '../boards/scheduleRecurrence.js';

/**
 * Nächster Lauf nach `after` — oder `null`, wenn er hinter `endsAt` läge.
 * Ohne `endsAt` identisch zu `computeNextRun`.
 */
export function nextRunBeforeEnd(
  recurrence: ScheduleRecurrence,
  timezone: string,
  after: Date,
  endsAt: Date | null
): Date | null {
  const next = computeNextRun(recurrence, timezone, after);
  if (endsAt && next.getTime() > endsAt.getTime()) return null;
  return next;
}

/** Der Lauf, der jetzt startet, ist der letzte: danach passt keiner mehr vor das Ende. */
export function isLastRun(
  recurrence: ScheduleRecurrence,
  timezone: string,
  now: Date,
  endsAt: Date | null
): boolean {
  return endsAt != null && nextRunBeforeEnd(recurrence, timezone, now, endsAt) === null;
}

/** Hinweis für den Prompt des letzten Laufs. */
export function lastRunNote(endsAt: Date, timezone: string): string {
  const date = new Intl.DateTimeFormat('de-DE', {
    timeZone: timezone,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(endsAt);
  return `Dies ist der letzte Lauf dieser Aufgabe (endet am ${date}). Sag das am Ende kurz.`;
}
