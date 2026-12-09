import { type StartSuggestion } from '@gruenerator/contracts';

const DE: StartSuggestion[] = [
  { text: 'Erstelle ein Sharepic zu einem aktuellen Thema aus meinem Ort', kind: 'image' },
  { text: 'Schreib einen Instagram-Post zur nächsten Aktion unseres Ortsverbands', kind: 'text' },
  { text: 'Entwirf einen Antrag für den Stadtrat zu mehr Radwegen', kind: 'text' },
  { text: 'Was sagt unser Wahlprogramm zum Klimaschutz in Kommunen?', kind: 'research' },
];

const AT: StartSuggestion[] = [
  { text: 'Erstelle ein Sharepic zu einem aktuellen Thema aus meiner Gemeinde', kind: 'image' },
  { text: 'Schreib einen Instagram-Post zur nächsten Aktion unserer Bezirksgruppe', kind: 'text' },
  { text: 'Entwirf einen Antrag für den Gemeinderat zu mehr Radwegen', kind: 'text' },
  { text: 'Was sagt das Grüne Programm zum Klimaschutz in Gemeinden?', kind: 'research' },
];

/** Fixed entries, shown only when personal suggestions are not possible. */
export function starterSet(locale: 'de-DE' | 'de-AT'): StartSuggestion[] {
  return locale === 'de-AT' ? AT : DE;
}
