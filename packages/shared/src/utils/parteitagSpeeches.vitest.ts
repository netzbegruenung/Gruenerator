import { describe, expect, it } from 'vitest';

import {
  groupSpeechesByDay,
  seatTypeOfPlace,
  sentenceAt,
  speechDisplayPlace,
  speechMatchesSearch,
  transcriptParagraphs,
} from './parteitagSpeeches';

const w = (word: string, start: number, end = start + 0.3) => ({ word, start, end });

describe('speechDisplayPlace', () => {
  it('shows the place a person was elected to, not the round they lost', () => {
    expect(speechDisplayPlace({ listPlace: 12, elected: false, electedPlace: 14 })).toBe(14);
  });
  it('gives no place to a speech whose person is not on the list', () => {
    expect(speechDisplayPlace({ listPlace: 49, elected: false, electedPlace: null })).toBeNull();
  });
  it('keeps the list place for elected and unknown outcomes', () => {
    expect(speechDisplayPlace({ listPlace: 4, elected: true, electedPlace: null })).toBe(4);
    expect(speechDisplayPlace({ listPlace: 2, elected: null, electedPlace: null })).toBe(2);
  });
});

describe('seatTypeOfPlace', () => {
  it('makes odd places Frauenplätze', () => {
    expect(seatTypeOfPlace(1)).toBe('frauenplatz');
    expect(seatTypeOfPlace(14)).toBe('offen');
  });
});

describe('groupSpeechesByDay', () => {
  const s = (
    lastName: string,
    day: string,
    listPlace: number,
    elected: boolean | null,
    electedPlace: number | null = null
  ) => ({
    lastName,
    day,
    dayLabel: day === '2026-11-13' ? 'Freitag' : 'Samstag',
    listPlace,
    elected,
    electedPlace,
  });
  it('orders days chronologically and speeches by displayed place, placeless last', () => {
    const groups = groupSpeechesByDay([
      s('Bolle', '2026-11-14', 49, false),
      s('Eisentraut', '2026-11-13', 12, false, 14),
      s('Hanses', '2026-11-13', 13, true),
      s('Röls', '2026-11-13', 12, true),
      s('Schnepp', '2026-11-14', 49, true),
    ]);
    expect(groups.map((g) => g.dayLabel)).toEqual(['Freitag', 'Samstag']);
    expect(groups[0]!.speeches.map((x) => x.lastName)).toEqual(['Röls', 'Hanses', 'Eisentraut']);
    expect(groups[1]!.speeches.map((x) => x.lastName)).toEqual(['Schnepp', 'Bolle']);
    expect([groups[0]!.firstPlace, groups[0]!.lastPlace]).toEqual([12, 14]);
  });
});

describe('transcriptParagraphs', () => {
  it('drops a lone moderation word, splits sentences and starts paragraphs at pauses', () => {
    const paras = transcriptParagraphs([
      w('Wort.', 0),
      w('Liebe', 10),
      w('Freunde,', 10.4),
      w('hallo.', 10.8),
      w('Zweiter', 11.2),
      w('Satz.', 11.5),
      w('Nach', 14),
      w('Pause.', 14.3),
    ]);
    expect(paras.map((p) => p.map((s) => s.text))).toEqual([
      ['Liebe Freunde, hallo.', 'Zweiter Satz.'],
      ['Nach Pause.'],
    ]);
    expect(paras[1]![0]).toMatchObject({ index: 2, start: 14 });
  });
  it('caps a paragraph at four sentences', () => {
    const words = Array.from({ length: 6 }, (_, i) => [w('Satz', i), w(`${i}.`, i + 0.4)]).flat();
    expect(transcriptParagraphs(words).map((p) => p.length)).toEqual([4, 2]);
  });
  it('finds the sentence running at a time', () => {
    const paras = transcriptParagraphs([
      w('Eins', 1),
      w('zwei.', 1.3),
      w('Drei', 2),
      w('vier.', 2.3),
    ]);
    expect(sentenceAt(paras, 0.5)).toBe(-1);
    expect(sentenceAt(paras, 1.5)).toBe(0);
    expect(sentenceAt(paras, 5)).toBe(1);
  });
});

describe('speechMatchesSearch', () => {
  const s = { firstName: 'Julia', lastName: 'Eisentraut', kv: 'Lippe' };
  it('finds by name or Kreisverband, ignoring case and outer spaces', () => {
    expect(speechMatchesSearch(s, ' lippe ')).toBe(true);
    expect(speechMatchesSearch(s, 'EISEN')).toBe(true);
    expect(speechMatchesSearch(s, '')).toBe(true);
    expect(speechMatchesSearch(s, 'essen')).toBe(false);
  });
});
