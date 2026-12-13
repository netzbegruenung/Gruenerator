import { type ScheduleRecurrence } from '@gruenerator/contracts';
import { describe, expect, it } from 'vitest';

import { computeNextRun } from '../boards/scheduleRecurrence.js';

import { isLastRun, lastRunNote, nextRunBeforeEnd } from './recurringEnd.js';

const TZ = 'Europe/Berlin';
const DAILY_9: ScheduleRecurrence = { frequency: 'daily', hour: 9, minute: 0 };
// Mittwoch 2026-12-09 10:00 Berlin (09:00 UTC) — heutiger 9-Uhr-Slot schon vorbei.
const NOW = new Date('2026-12-09T09:00:00Z');

describe('nextRunBeforeEnd', () => {
  it('ohne Ende identisch zu computeNextRun', () => {
    expect(nextRunBeforeEnd(DAILY_9, TZ, NOW, null)).toEqual(computeNextRun(DAILY_9, TZ, NOW));
  });

  it('liefert den nächsten Lauf, solange er nicht nach dem Ende liegt (Grenze eingeschlossen)', () => {
    const next = computeNextRun(DAILY_9, TZ, NOW);
    expect(nextRunBeforeEnd(DAILY_9, TZ, NOW, next)).toEqual(next);
    expect(nextRunBeforeEnd(DAILY_9, TZ, NOW, new Date(next.getTime() + 1))).toEqual(next);
  });

  it('null, sobald der nächste Lauf hinter dem Ende läge', () => {
    const next = computeNextRun(DAILY_9, TZ, NOW);
    expect(nextRunBeforeEnd(DAILY_9, TZ, NOW, new Date(next.getTime() - 1))).toBeNull();
  });
});

describe('isLastRun', () => {
  // „Jeden Tag bis Freitag": Ende Fr 2026-12-11 23:59 Berlin.
  const endsFriday = new Date('2026-12-11T22:59:00Z');

  it('Donnerstag-Lauf ist nicht der letzte, Freitag-Lauf schon', () => {
    const thursday = new Date('2026-12-10T08:00:00Z'); // Lauf Do 9:00 startet
    const friday = new Date('2026-12-11T08:00:00Z'); // Lauf Fr 9:00 startet
    expect(isLastRun(DAILY_9, TZ, thursday, endsFriday)).toBe(false);
    expect(isLastRun(DAILY_9, TZ, friday, endsFriday)).toBe(true);
  });

  it('ohne Ende nie der letzte Lauf', () => {
    expect(isLastRun(DAILY_9, TZ, NOW, null)).toBe(false);
  });
});

describe('lastRunNote', () => {
  it('nennt das Ende als deutsches Datum in der Zeitzone der Aufgabe', () => {
    // 23:30 UTC am 11.12. ist in Berlin schon der 12.12.
    expect(lastRunNote(new Date('2026-12-11T23:30:00Z'), TZ)).toBe(
      'Dies ist der letzte Lauf dieser Aufgabe (endet am 12.12.2026). Sag das am Ende kurz.'
    );
  });
});
