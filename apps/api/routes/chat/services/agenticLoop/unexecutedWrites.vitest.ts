import { describe, expect, it } from 'vitest';

import { type PersistedStep } from './types.js';
import { replaceUnexecutedClaims, unexecutedWrites } from './unexecutedWrites.js';

const step = (toolName: string, error?: string, more: object = {}): PersistedStep =>
  ({
    toolCallId: 'c',
    toolName,
    args: {},
    result: error ? { error } : { note: 'geschrieben' },
    ...more,
  }) as PersistedStep;
const DENIED = 'Vom Nutzer abgelehnt. Der Aufruf wurde NICHT ausgeführt, es ist nichts passiert.';
const answer = (text: string, ...steps: PersistedStep[]) =>
  replaceUnexecutedClaims(text, unexecutedWrites(steps)).text;

describe('Erfolgsmeldungen ohne Ausführung', () => {
  it('ersetzt sie nach einer abgelehnten Karte', () => {
    expect(
      answer(
        'Ich habe den Jour fixe am 5. Januar um 09:00 Uhr gelöscht.',
        step('termin_loeschen', DENIED)
      )
    ).toBe('Der Termin wurde nicht gelöscht. Was soll anders sein?');
  });

  it('ersetzt sie nach einem Fehler und lässt den Rest stehen', () => {
    expect(
      answer(
        'Am 7. Januar bist du frei.\n\nIch habe den Termin auf den 7. Januar verschoben. Brauchst du noch etwas?',
        step('termin_bearbeiten', 'Es ist nichts zu ändern.')
      )
    ).toBe(
      'Am 7. Januar bist du frei.\n\nDer Termin wurde nicht geändert. Brauchst du noch etwas?'
    );
    expect(answer('Erledigt!', step('termin_anlegen', 'Kein Projekt.'))).toBe(
      'Der Termin wurde nicht angelegt.'
    );
  });

  it('lässt ehrliche Sätze, Ankündigungen und Fragen stehen', () => {
    for (const text of [
      'Der Löschversuch wurde abgelehnt – der Termin wurde nicht gelöscht.',
      'Es wurde nichts gelöscht. Was soll ich stattdessen tun?',
      'Sobald du zustimmst, wird der Termin gelöscht.',
      'Soll der Termin gelöscht werden?',
    ]) {
      expect(answer(text, step('termin_loeschen', DENIED))).toBe(text);
    }
  });

  it('ersetzt sie auch, wenn gar kein Werkzeug lief', () => {
    const claim = (text: string, earlier: PersistedStep[] | null = []) =>
      replaceUnexecutedClaims(text, unexecutedWrites([], earlier)).text;
    const truth =
      'Im Kalender ist noch nichts eingetragen oder geändert. Soll ich das jetzt machen?';
    const lie =
      'Ich habe den Termin für den Neujahrsputz am Samstag als ganztägiges Ereignis in deinen Kalender eingetragen.';
    expect(claim(lie)).toBe(truth);
    expect(claim('Ich habe mir den Termin am Samstag (2.1.2027) notiert.')).toBe(truth);
    // Früher geschrieben, unbekannter Verlauf, eigener Text des Modells, Nachgelesenes.
    expect(claim(lie, [step('termin_anlegen')])).toBe(lie);
    expect(claim(lie, null)).toBe(lie);
    for (const text of [
      'Ich habe den Termin in die Einladung eingetragen.',
      'Am Freitag ist im Kalender der Zahnarzt eingetragen.',
      'Erledigt!',
    ]) {
      expect(claim(text)).toBe(text);
    }
  });

  it('greift nicht, wenn im Turn etwas geschrieben wurde', () => {
    const text = 'Ich habe den Termin gelöscht.';
    const failed = step('termin_loeschen', 'Mehrere Termine passen.');
    expect(answer(text, failed, step('termin_loeschen'))).toBe(text);
    expect(answer(text, failed, step('termin_anlegen'))).toBe(text);
    expect(answer(text, failed, step('delete_event', undefined, { serverName: 'Google' }))).toBe(
      text
    );
    expect(answer(text, step('kalender_lesen'))).toBe(text);
  });

  it('lässt sich von einem lesenden Konnektor-Aufruf nicht abhalten', () => {
    const steps = [
      step('m1__read_page', undefined, { serverName: 'Notion' }),
      step('termin_loeschen', DENIED),
    ];
    const text = 'Ich habe den Termin gelöscht.';
    const after = (isReadOnly?: (toolName: string) => boolean) =>
      replaceUnexecutedClaims(text, unexecutedWrites(steps, null, isReadOnly)).text;
    expect(after((name) => name === 'm1__read_page')).toMatch(/^Der Termin wurde nicht gelöscht/);
    // Ohne Angabe des Servers könnte der Aufruf geschrieben haben.
    expect(after()).toBe(text);
  });
});
