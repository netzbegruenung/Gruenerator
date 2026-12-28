import { describe, expect, it } from 'vitest';

import { dayTable, easterSunday, namedDays } from './dayTable.js';

describe('dayTable', () => {
  it('kennt Ostern', () => {
    expect([2024, 2025, 2026, 2027, 2038].map(easterSunday)).toEqual([
      '2024-03-31',
      '2025-04-20',
      '2026-04-05',
      '2027-03-28',
      '2038-04-25',
    ]);
  });

  it('nennt über den Jahreswechsel Wochentage und Feiertage', () => {
    const table = dayTable('2026-12-27', 'de-DE');
    expect(table).toContain(
      'So 27.12.2026 = 2026-12-27 heute\nMo 28.12.2026 = 2026-12-28 morgen (Montag)\n'
    );
    expect(table).toContain('Fr 1.1.2027 = 2027-01-01 (Freitag)\n');
    expect(table).toContain('Fr 8.1.2027 = 2027-01-08 (Freitag in einer Woche)\n');
    expect(table).toContain('Do 14.1.2027 = 2027-01-14 (Donnerstag in zwei Wochen)\n');
    expect(table).toContain('Vergangen: So 20.12.2026,');
    expect(table).toContain('Sa 26.12.2026\nWeitere Montage: 2027-01-18, 2027-01-25,');
    expect(table).toContain('Sa 2027-03-27 Ostersamstag');
    expect(table).toContain('So 2027-03-28 Beginn der Sommerzeit');
    expect(table).toContain('So 2027-10-31 Ende der Sommerzeit');
    expect(table).not.toContain('2026-12-26 2. Weihnachtstag');
  });

  it('trennt Deutschland und Österreich', () => {
    const names = (locale: 'de-DE' | 'de-AT') => namedDays(2027, locale).map(([, name]) => name);
    expect(names('de-AT')).toEqual(
      expect.arrayContaining(['Nationalfeiertag', 'Fronleichnam', 'Karfreitag (kein Feiertag)'])
    );
    expect(names('de-AT')).not.toContain('Tag der Deutschen Einheit');
    expect(names('de-DE')).toContain('Karfreitag');
  });
});
