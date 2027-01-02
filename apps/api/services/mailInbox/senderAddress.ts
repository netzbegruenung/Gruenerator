import { MAILBOX } from './envelope.js';

/**
 * The value without quoted strings and comments, so that nothing in a display name can
 * pass for the address. `null` if one of them is not closed.
 */
function withoutQuotedAndComments(value: string): string | null {
  let bare = '';
  let depth = 0;
  let quoted = false;
  for (let i = 0; i < value.length; i++) {
    const char = value[i];
    if (char === '\\' && (quoted || depth > 0)) {
      i++;
    } else if (quoted) {
      quoted = char !== '"';
    } else if (char === '(') {
      depth++;
    } else if (char === ')' && depth > 0) {
      depth--;
    } else if (depth === 0) {
      if (char === '"') {
        quoted = true;
        bare += ' ';
      } else {
        bare += char;
      }
    }
  }
  return quoted || depth > 0 ? null : bare;
}

/**
 * The one address of a From value, lowercased. `''` for groups, lists and anything
 * ambiguous. ASCII only: a domain has to be in the punycode form that
 * Authentication-Results and DKIM use.
 */
export function senderAddress(value: string): string {
  const bare = withoutQuotedAndComments(value)?.trim();
  if (!bare || /[,;:]/.test(bare)) return '';
  const match = MAILBOX.exec(bare);
  // The pattern only lets ASCII through, so lowercasing cannot create look-alikes.
  return (match?.[1] ?? match?.[2])?.toLowerCase() ?? '';
}
