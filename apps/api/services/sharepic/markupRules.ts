/**
 * Die eine Formulierung dafür, wie Auszeichnung in einem Sharepic-Text
 * aussieht. Der Op-Planer (`buildCanvasSuggestPrompt`) für Chat-Bearbeitung
 * und Studio spricht sie. Was der Editor rendert, steht in
 * `@gruenerator/contracts` (`inlineMarks.ts`) — die Regel hier muss dieselbe
 * Form beschreiben, sonst tippt das Modell etwas, das niemand zeichnet.
 */
export const SHAREPIC_MARKUP_RULES = [
  'Auszeichnung nur in längeren Textfeldern (Text, Beschreibung, Unterzeile) und sparsam: **fett** für ein bis zwei Schlüsselbegriffe — im Info-Text den ersten Satz —, _kursiv_ für Titel und Zitate, <u>unterstrichen</u> nur auf ausdrücklichen Wunsch.',
  'Nie in Überschriften, Dreizeilern, Zitaten, Datums- oder Ortsfeldern. Kein anderes Markdown: kein "#", keine Links, keine Tabellen.',
];
