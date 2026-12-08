/** Text helpers shared by the plan validator and the hook title screening. */
import { normalizeToken } from './transcriptUnits.js';

/** "1.000", "1000" and "70,5" compare as 1000 and 70.5. Thousands dots go. */
export function numbersIn(text: string): string[] {
  const matches = text.match(/\d+(?:[.,]\d+)*/g) ?? [];
  return matches.map((m) => {
    const decimal = /,\d{1,2}$/.test(m);
    const digits = m.replace(/\.(?=\d{3}(?:\D|$))/g, '');
    return decimal ? digits.replace(',', '.') : digits.replace(/,/g, '');
  });
}

export function quotesIn(text: string): string[] {
  return [...text.matchAll(/[„"»«“]([^„"»«“”]{3,})[“”"«»]/g)].map((m) => m[1].trim());
}

export function normalizeText(text: string): string {
  return text.split(/\s+/).map(normalizeToken).filter(Boolean).join(' ');
}
