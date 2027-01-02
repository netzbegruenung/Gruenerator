import { headerFields } from './headerBlock.js';

// No `u` flag on purpose: `/i` then never folds a non-ASCII letter (Kelvin sign) into ASCII.
const ADDRESS = "[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9.-]+";
export const MAILBOX = new RegExp(`^(?:[^<>]*<\\s*(${ADDRESS})\\s*>|(${ADDRESS}))$`, 'i');

/**
 * Splits on commas outside quoted strings. A scan, not a regex: the obvious
 * pattern is quadratic on repeated `\"` without a closing quote.
 */
function splitList(value: string): string[] {
  const entries: string[] = [];
  let start = 0;
  let quoted = false;
  for (let i = 0; i < value.length; i++) {
    const char = value[i];
    if (quoted && char === '\\') {
      i++;
    } else if (char === '"') {
      quoted = !quoted;
    } else if (char === ',' && !quoted) {
      entries.push(value.slice(start, i));
      start = i + 1;
    }
  }
  entries.push(value.slice(start));
  return entries;
}

/**
 * Addresses of the topmost Envelope-to line (the one our mail server wrote; it
 * also names Bcc recipients), lowercased, only at exactly `domain`, no duplicates.
 */
export function recipientsFromEnvelope(rawHeaders: string, domain: string): string[] {
  const value = headerFields(rawHeaders).fields.find(
    (field) => field.name === 'envelope-to'
  )?.value;
  if (value === undefined) return [];

  const wanted = domain.toLowerCase();
  const found = new Set<string>();
  for (const entry of splitList(value)) {
    const match = MAILBOX.exec(entry.trim());
    const address = (match?.[1] ?? match?.[2])?.toLowerCase();
    if (address && address.slice(address.indexOf('@') + 1) === wanted) found.add(address);
  }
  return [...found];
}
