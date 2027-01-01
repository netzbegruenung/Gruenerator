/**
 * The slide kinds a carousel's middle slides are built from: the content
 * Seiten of the Vorlagen catalogue. Drafted carousels repeated one build
 * (dachzeile + headline + absatz on 60 of 122 middle slides, 26.11.2026)
 * while the catalogue offers an image strip, a large number, question and
 * answer, a list, a chart. Only the build goes along, never the Seite's
 * colour: a carousel keeps one surface (`carouselLook.ts`), and a photo
 * ground in the middle would break it, so photo Seiten stay out.
 */
import {
  type SharepicBrand,
  type SharepicCreatorLocale,
  type SharepicItem,
} from '@gruenerator/contracts';

import { listSharepicSeiten } from '../sharepicVorlagen/catalog.js';

const itemName = (item: SharepicItem) =>
  item.type === 'bild' ? `bild (ausschnitt ${item.ausschnitt})` : item.type;

export function carouselSeitenText(
  locale: SharepicCreatorLocale,
  brand: SharepicBrand | null
): string {
  const seen = new Set<string>();
  const lines = listSharepicSeiten(locale, brand ?? 'gruene')
    .filter((s) => s.rolle === 'inhalt' && s.slide.background.kind === 'farbe')
    .flatMap((s) => {
      const build = s.slide.items.map(itemName).join(' + ');
      if (seen.has(build)) return [];
      seen.add(build);
      // The build only: catalogue titles name colours („auf Creme“), and the model took them.
      return [`- ${build}`];
    });
  if (lines.length === 0) return '';
  return `## Slide-Arten aus den Vorlagen

So bauen die Vorlagen die Slides zwischen Cover und Schluss. Wechsle die Art von Slide zu Slide – zwei gleich gebaute Slides hintereinander nur in einer Fotostrecke, einem Textslider oder einem Interview (frage + absatz). Nimm von einer Art nur den Aufbau: die Fläche bleibt die des Karussells.

${lines.join('\n')}`;
}

/**
 * What makes several slides one story. Without it the drafts set statement next
 * to statement (compared on 22.12.2026). The rules on persons and connectives
 * answer what the first version still got wrong: „sie“ before anyone was
 * introduced, „Doch“ on two slides in a row, and a councillor who suddenly worked
 * the night shift the order only spoke of.
 */
export const CAROUSEL_STORY_TEXT = `## Eine Geschichte über alle Slides

- Erzähl EINE zusammenhängende Geschichte: Schreib zuerst alle Texte hintereinander, dann verteile sie auf die Slides.
- Der Hook ist eine Frage oder ein Moment, keine Überschrift. Der Schluss löst ihn ein.
- Jede Slide knüpft an die vorige an, keine wiederholt eine frühere. Wechsle die Verknüpfung (Frage und Antwort, „Doch …“, „Denn …“, „Deshalb …“) – nie zweimal hintereinander dieselbe.
- Stell jede Person und jede Sache vor, bevor „sie“, „er“ oder „das“ auf sie verweist.
- Schreib ganze, einfache Sätze statt Stichworte.
- Verknüpfe keine Angaben, die der Auftrag nicht verknüpft, und erfinde nichts.
- Schreib niemandem etwas zu, was der Auftrag nicht über genau diese Person sagt: Aus „Wer Spätschicht hat, …“ wird nie „Ich habe Spätschicht“, auch nicht neben einem Foto.
- Nur die erste Slide braucht ein Foto, die übrigen dürfen reine Schrift sein.
- Höchstens zwei Slides mit derselben Kombination von Elementen: nutze zahl, frage, absatz allein, liste, vergleich oder aufruf, wo der Stoff sie hergibt.`;

/**
 * What makes a single image work at a glance. Flash writes whole sentences into
 * the headline, and the longest line sets the type size (compared on 22.12.2026).
 */
export const SINGLE_IMAGE_TEXT = `## Einzelbild: auf einen Blick

- Die Überschrift ist kurz und groß: höchstens sechs Wörter auf zwei oder drei etwa gleich langen Zeilen, möglichst keine Zeile über 14 Zeichen. Die längste Zeile bestimmt die Schriftgröße für alle.
- Sie sagt das Wichtigste zugespitzt: eine Haltung, eine Einladung oder die stärkste Zahl. Woher, wo und wie viel im Einzelnen gehört in den Text darunter.
- Wörtlich vorgegebene Texte und Zitate bleiben, wie sie sind.
- Keine Dachzeile, die nur Stimmung macht.
- Auf einem Foto steht der Text unten oder oben über die ganze Breite. „links“ und „rechts“ nur, wenn sonst eine Person verdeckt wäre: Die Spalte ist schmal und macht die Schrift klein.`;
