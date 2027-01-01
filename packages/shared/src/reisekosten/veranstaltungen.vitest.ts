import { describe, expect, it } from 'vitest';

import {
  abrechenbareVeranstaltungen,
  reisezeitenVon,
  veranstaltungenFuer,
  VERANSTALTUNGEN,
  zeitraumText,
} from './veranstaltungen.js';

describe('veranstaltungen', () => {
  it('has unique ids and a Funktion for every event', () => {
    const ids = VERANSTALTUNGEN.map((v) => v.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(VERANSTALTUNGEN.every((v) => v.funktion.length > 0)).toBe(true);
  });

  it('prefills only travel times whose hour is known', () => {
    expect(reisezeitenVon({ beginn: '2026-10-17T11:00', ende: '2026-10-18' })).toEqual({
      reisebeginn: '2026-10-17T11:00',
      rueckkehr: '',
    });
    expect(reisezeitenVon({})).toEqual({ reisebeginn: '', rueckkehr: '' });
  });

  it('formats a range and a single day', () => {
    expect(zeitraumText({ beginn: '2026-12-04T15:00', ende: '2026-12-06T14:00' })).toBe(
      '04.12.–06.12.2026'
    );
    expect(zeitraumText({ beginn: '2026-11-07T10:00', ende: '2026-11-07' })).toBe('07.11.2026');
  });

  it('lists events that have begun and are still within the claim window, newest first', () => {
    const list = abrechenbareVeranstaltungen(new Date('2026-12-13T09:00:00'));
    const ids = list.map((v) => v.id);
    expect(ids).toContain('bdk-52'); // 04.–06.12., claimed afterwards
    expect(ids).toContain('laenderrat'); // undated stays
    const dated = list.filter((v) => v.beginn).map((v) => v.beginn ?? '');
    expect(dated).toEqual([...dated].sort().reverse());
  });

  it('hides events that have not begun yet', () => {
    const ids = abrechenbareVeranstaltungen(new Date('2026-12-03T20:00:00')).map((v) => v.id);
    expect(ids).not.toContain('bdk-52');
  });

  it('keeps an event from its first day', () => {
    const ids = abrechenbareVeranstaltungen(new Date('2026-12-04T08:00:00')).map((v) => v.id);
    expect(ids).toContain('bdk-52');
  });

  it('drops an event once the 3-month claim window is over', () => {
    expect(abrechenbareVeranstaltungen(new Date('2027-01-11T09:00:00')).map((v) => v.id)).toContain(
      'lpt-by-2026'
    );
    expect(
      abrechenbareVeranstaltungen(new Date('2027-01-12T09:00:00')).map((v) => v.id)
    ).not.toContain('lpt-by-2026'); // ended 11.10.2026
  });

  it('shows a Landesverband its own events and the federal ones', () => {
    const ids = veranstaltungenFuer('Bayern', new Date('2026-12-13T09:00:00')).map((v) => v.id);
    expect(ids).toContain('lpt-by-2026');
    expect(ids).toContain('bdk-52');
    expect(ids).not.toContain('ldk-nrw');
  });
});
