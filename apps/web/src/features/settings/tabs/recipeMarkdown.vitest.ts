/**
 * Rezept-Abschnitte gehen als Markdown in den Prompt — was der Editor
 * zurückgibt, muss dasselbe sagen wie das, was hineinging.
 *
 * Run with: cd apps/web && npx vitest run src/features/settings/tabs/recipeMarkdown.vitest.ts
 */
import { MarkdownManager } from '@tiptap/markdown';
import { describe, expect, it } from 'vitest';

import { markdownForEditor, markdownFromEditor, recipeMarkdownExtensions } from './recipeMarkdown';

const manager = new MarkdownManager({ extensions: recipeMarkdownExtensions });
const roundTrip = (markdown: string) =>
  markdownFromEditor(manager.serialize(manager.parse(markdownForEditor(markdown))));

describe('Rezept-Markdown durch den Editor', () => {
  it('lässt ein & als Zeichen stehen, statt &amp; in den Prompt zu schreiben', () => {
    expect(roundTrip('**Stimme & Vokabular:** knapp.')).toBe('**Stimme & Vokabular:** knapp.');
  });

  it('behält ein <Datum> außerhalb von Code als Text', () => {
    expect(roundTrip('Ort, <Datum> – Text.')).toBe('Ort, <Datum> – Text.');
  });

  it('lässt Code-Spannen wörtlich, auch mit < und &', () => {
    expect(roundTrip('Muster: `Erfurt, <Datum> – 29. & 30.`')).toBe(
      'Muster: `Erfurt, <Datum> – 29. & 30.`'
    );
  });

  it('behält Tilde, Fett, Listen und den Genderstern', () => {
    const input =
      '**Länge:** ~2.500 Zeichen\n\n- **Sach-PM:** Bürger*innen ansprechen\n- zweiter Punkt';
    const out = roundTrip(input);
    expect(out).toContain('~2.500');
    expect(out).toContain('- **Sach-PM:**');
    // `\*` ist gültiges Markdown für einen wörtlichen Stern und liest sich für das Modell gleich.
    expect(out.replace(/\\\*/g, '*')).toBe(input);
  });

  it('ist stabil: ein zweiter Durchlauf ändert nichts mehr', () => {
    const once = roundTrip('**A & B** mit `x < y` und Minister*innen ~3 Sätze.');
    expect(roundTrip(once)).toBe(once);
  });

  it('macht aus einer URL keinen Link', () => {
    expect(roundTrip('Siehe https://gruene.de dazu.')).toBe('Siehe https://gruene.de dazu.');
  });
});
