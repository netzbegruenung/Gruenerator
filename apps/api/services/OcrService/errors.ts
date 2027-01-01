/**
 * Die OCR hat das Dokument gelesen und keine Schrift gefunden (leere Seite,
 * reines Bild) — kein Ausfall des Anbieters. Bleibt unverpackt, damit jeder
 * Aufrufer es am Typ erkennt statt an der englischen Meldung (#6823).
 */
export class NoTextExtractedError extends Error {
  override name = 'NoTextExtractedError';
  constructor() {
    super('No text extracted from document');
  }
}
