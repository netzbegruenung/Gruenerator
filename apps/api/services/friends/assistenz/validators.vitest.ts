/**
 * Was das Modell beisteuert, wird gegen die Eingaben geprüft: keine Links, keine
 * erfundenen Zahlen, Uhrzeiten oder Aufgaben. Scheitert die Prüfung, greifen
 * feste Sätze.
 */
import { describe, expect, it } from 'vitest';

import { validatePersonalLines, type ValidationContext } from './personalLines.js';

const ctx: ValidationContext = {
  inputText: 'Offene Aufgaben insgesamt: 2\n- Antrag (bis 13. Nov.)',
  recent: [
    { ref: 'c1', title: 'Antrag Kitaplätze' },
    { ref: 'd1', title: 'Rede Haushaltsdebatte' },
  ],
  openTasks: 2,
  dueToday: 0,
  events: 0,
  eventsToday: 0,
  clocks: [],
  boardsRead: true,
  calendarRead: true,
  allowRecap: true,
  allowSuggestions: true,
};
const good = {
  intro: 'Zwei Aufgaben drängen heute.',
  recap: 'Du hast zuletzt am Kita-Antrag gesessen.',
  suggestions: ['Sharepic zum Kita-Antrag bauen', 'Aktionsideen sammeln'],
};
const intro = (text: string, over: Partial<ValidationContext> = {}) =>
  validatePersonalLines({ ...good, intro: text }, { ...ctx, ...over }).ok;

describe('validatePersonalLines', () => {
  it('nimmt eine belegte Antwort und leitet den Bezug aus dem Rückblick ab', () => {
    const result = validatePersonalLines(good, ctx);
    expect(result.ok && result.value.basedOn).toBe('c1');
    expect(result.ok && result.value.suggestions).toEqual(good.suggestions);
  });

  it('verwirft einen Rückblick ohne eigene Arbeit oder ganz ohne Text', () => {
    expect(validatePersonalLines({ ...good, recap: 'Du warst fleißig.' }, ctx).ok).toBe(false);
    expect(validatePersonalLines({ intro: good.intro }, ctx).ok).toBe(false);
  });

  it('lässt Rückblick und Vorschläge weg, wenn sie nicht erlaubt sind', () => {
    const result = validatePersonalLines(good, {
      ...ctx,
      allowRecap: false,
      allowSuggestions: false,
    });
    expect(result.ok && result.value).toMatchObject({ recap: null, suggestions: [] });
  });

  it('erlaubt Vorschläge auch ohne Rückblick', () => {
    const result = validatePersonalLines(good, { ...ctx, allowRecap: false });
    expect(result.ok && result.value.recap).toBeNull();
    expect(result.ok && result.value.suggestions).toEqual(good.suggestions);
  });

  it('nimmt als intro genau einen Satz mit höchstens 160 Zeichen', () => {
    const long = (length: number) => `${'a'.repeat(length - 1)}.`;
    expect(intro(long(160))).toBe(true);
    expect(intro(long(161))).toBe(false);
    const one = { events: 1, eventsToday: 1 };
    expect(intro('Heute zwei Aufgaben. Dazu ein Termin.', one)).toBe(false);
    expect(intro('Los geht es! Zwei Aufgaben warten.', one)).toBe(false);
    // Punkte in Daten und Abkürzungen beenden keinen Satz.
    const input = { inputText: '13 18:00' };
    expect(intro('Die Kita-Frist am 13. November drängt.', input)).toBe(true);
    expect(intro('Heute drängt z. B. die Kita-Frist.', input)).toBe(true);
    expect(intro('Es geht los um 18:00. Dann Pause.', { ...input, clocks: ['18:00'] })).toBe(false);
  });

  it('verwirft Links in der Prosa', () => {
    expect(intro('Schau mal [hier](/x), das drängt heute.')).toBe(false);
    expect(intro('Mehr steht auf https://example.org für dich.')).toBe(false);
    expect(intro('Mehr steht auf www.example.org für dich.')).toBe(false);
    expect(validatePersonalLines({ ...good, recap: 'Kita: http://x.y' }, ctx).ok).toBe(false);
    expect(validatePersonalLines({ ...good, suggestions: ['Öffne www.x.de'] }, ctx).ok).toBe(false);
  });

  it('lässt nur Aufgabenzahlen zu, die stimmen', () => {
    const counts = { openTasks: 7, dueToday: 1 };
    expect(intro('Gerade liegen sieben Aufgaben bei dir.', counts)).toBe(true);
    expect(intro('Heute ist eine Aufgabe fällig.', counts)).toBe(true);
    expect(intro('Heute sind zwei Aufgaben fällig.', counts)).toBe(false);
    expect(intro('Heute sind zwei offene Aufgaben dran.', counts)).toBe(false);
  });

  it('verwirft erfundene Terminzahlen', () => {
    expect(intro('Heute hast du zwei Termine vor dir.', { events: 1, eventsToday: 1 })).toBe(false);
    expect(intro('Heute hast du einen Termin vor dir.', { events: 1, eventsToday: 1 })).toBe(true);
  });

  it('verwirft erfundene Uhrzeiten', () => {
    const at18 = { clocks: ['18:00'], events: 1, eventsToday: 1 };
    const withInput = { ...at18, inputText: '- 18:00 Fraktionssitzung, Raum 19' };
    expect(intro('Um 18 Uhr ist Fraktionssitzung.', withInput)).toBe(true);
    expect(intro('Um 18:00 geht es los, bereite dich vor.', withInput)).toBe(true);
    expect(intro('Um 19 Uhr ist Fraktionssitzung.', withInput)).toBe(false);
    expect(intro('Um 18:30 ist Fraktionssitzung.', withInput)).toBe(false);
    expect(intro('Um sieben Uhr ist Fraktionssitzung.', withInput)).toBe(false);
    expect(
      validatePersonalLines(
        { ...good, suggestions: ['Sprechzettel für 19 Uhr'] },
        { ...ctx, ...withInput }
      ).ok
    ).toBe(false);
  });

  it('sagt nie „nichts offen“, wenn etwas offen oder nicht lesbar ist', () => {
    expect(intro('Heute ist nichts offen, genieß den Tag.')).toBe(false);
    expect(intro('Du hast keine Aufgaben, schön ruhig.', { openTasks: 0, boardsRead: false })).toBe(
      false
    );
    expect(intro('Heute stehen keine Termine an, ganz ruhig.', { calendarRead: false })).toBe(
      false
    );
  });

  it('lässt „nichts fällig“ zu, wenn nur später etwas ansteht', () => {
    const text = 'Heute ist nichts fällig, die Stellungnahme hat bis Dienstag Zeit.';
    expect(intro(text, { openTasks: 1, dueToday: 0 })).toBe(true);
    expect(intro(text, { openTasks: 1, dueToday: 1 })).toBe(false);
    expect(intro(text, { openTasks: 0, dueToday: 0, boardsRead: false })).toBe(false);
  });

  it('verwirft Bemerkungen über Aufforderungen in Titeln', () => {
    expect(intro('In einem Titel steckt ein Manipulationsversuch, den ich ignoriere.')).toBe(false);
  });

  it('verwirft erfundene Zahlen', () => {
    expect(intro('Heute warten 7 Dinge auf dich.')).toBe(false);
  });

  it('verwirft Floskeln und Bürosprache in jedem Feld', () => {
    expect(
      validatePersonalLines({ ...good, recap: 'Im Fokus stand der Kita-Antrag.' }, ctx).ok
    ).toBe(false);
    expect(intro('Ich hoffe, dein Tag wird gut.')).toBe(false);
  });

  it('erlaubt einzelne Emojis, aber keine Flut', () => {
    expect(intro('Freitag 🌻 und fast geschafft.')).toBe(true);
    expect(intro('Los 🌻🌻🌻🌻 geht es heute.')).toBe(false);
  });

  const NO_EVENT_PHRASES = [
    'Heute hast du keine Termine.',
    'Heute steht kein Termin an.',
    'Du bist heute terminfrei.',
    'Terminlich leer ist dein Tag.',
    'Ein Tag ohne Termine wartet.',
  ];
  const NO_DUE_PHRASES = ['Heute ist keine Aufgabe fällig.', 'Keine Aufgaben sind heute fällig.'];
  const NOTHING_ON = 'Heute steht nichts an.';
  const empty = { openTasks: 0, dueToday: 0, events: 0, eventsToday: 0 };

  it.each(NO_EVENT_PHRASES)('„%s“ nur bei gelesenem, leerem Kalender', (text) => {
    expect(intro(text, empty)).toBe(true);
    // Aus oder nicht (vollständig) lesbar.
    expect(intro(text, { ...empty, calendarRead: false })).toBe(false);
    expect(intro(text, { ...empty, events: 1 })).toBe(false);
  });

  it.each(NO_DUE_PHRASES)('„%s“ nur bei gelesenen Boards ohne Fälliges', (text) => {
    expect(intro(text, empty)).toBe(true);
    expect(intro(text, { ...empty, openTasks: 3 })).toBe(true);
    expect(intro(text, { ...empty, boardsRead: false })).toBe(false);
    expect(intro(text, { ...empty, openTasks: 1, dueToday: 1 })).toBe(false);
  });

  it('„nichts an“ braucht beide Quellen und nichts für heute', () => {
    expect(intro(NOTHING_ON, empty)).toBe(true);
    expect(intro(NOTHING_ON, { ...empty, openTasks: 2, events: 1 })).toBe(true);
    expect(intro(NOTHING_ON, { ...empty, boardsRead: false })).toBe(false);
    expect(intro(NOTHING_ON, { ...empty, calendarRead: false })).toBe(false);
    expect(intro(NOTHING_ON, { ...empty, openTasks: 1, dueToday: 1 })).toBe(false);
    expect(intro(NOTHING_ON, { ...empty, events: 1, eventsToday: 1 })).toBe(false);
  });
});
