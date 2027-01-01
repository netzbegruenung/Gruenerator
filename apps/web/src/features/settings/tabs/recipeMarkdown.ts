/**
 * Markdown ↔ Tiptap für die Rezept-Abschnitte im Landesverbands-Reiter.
 *
 * Gespeichert wird Markdown, denn das liest das Modell. Tiptaps Markdown-
 * Ausgabe ist dafür an zwei Stellen nicht gemacht:
 *
 *   - Text außerhalb von Code bekommt HTML-Entitäten (`encodeTextForMarkdown`
 *     in `@tiptap/markdown`, nicht abschaltbar): aus `Stimme & Vokabular`
 *     würde `Stimme &amp; Vokabular` — so stünde es im Prompt.
 *   - Beim Einlesen liest `marked` ein `<Datum>` außerhalb von Code als
 *     HTML-Tag, und Tiptap verwirft ihn.
 *
 * Gemessen an allen 121 Abschnitts-Vorlagen (Stand 03.12.2026): mit diesen
 * beiden Rändern sind 120 nach Ein- und Auslesen inhaltlich gleich; übrig
 * bleiben Maskierungen wie `\*innen` und eine kürzere Listeneinrückung.
 */
import { Markdown } from '@tiptap/markdown';
import { type AnyExtension } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';

/**
 * Nur, was Markdown ausdrücken kann: kein Unterstreichen (kein Markdown-
 * Gegenstück) und keine automatischen Links — eine URL im Text bliebe sonst
 * nicht als Text stehen, sondern käme als `[url](url)` zurück.
 */
export const recipeMarkdownExtensions: AnyExtension[] = [
  StarterKit.configure({ underline: false, link: false }),
  Markdown,
];

/** Teilt an Inline-Code-Spannen; ungerade Indizes sind Code. */
function mapOutsideCode(text: string, fn: (part: string) => string): string {
  return text
    .split(/(`[^`\n]*`)/g)
    .map((part, index) => (index % 2 === 1 ? part : fn(part)))
    .join('');
}

/** Vor dem Laden: `<` außerhalb von Code als Entität, damit `marked` es als Text liest. */
export function markdownForEditor(markdown: string): string {
  return mapOutsideCode(markdown, (part) => part.replace(/</g, '&lt;'));
}

/** Nach dem Auslesen: die Entitäten, die Tiptap eingesetzt hat, wieder als Zeichen. */
export function markdownFromEditor(markdown: string): string {
  return markdown
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/\\~/g, '~')
    .trim();
}
