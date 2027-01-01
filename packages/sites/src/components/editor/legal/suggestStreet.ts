/**
 * The way the street usually stands in an Impressum: no comma before the house number, a dash
 * for a range, the letter on the number. Returns null when there is nothing to suggest; it is
 * only ever offered, never applied by itself.
 */
export function suggestStreet(street: string): string | null {
  const original = street.trim();
  if (original === '') return null;
  const suggestion = original
    .replace(/\s+/g, ' ')
    .replace(/\s*,\s*(?=\d)/g, ' ')
    .replace(/(\d+)\s*[-–]\s*(\d+)/g, '$1–$2')
    .replace(/(\d)\s+([a-zA-Z])$/, '$1$2');
  return suggestion === original ? null : suggestion;
}
