export interface DkimVerdict {
  domain: string;
  pass: boolean;
}

export type Authenticity =
  | { authentic: true }
  | { authentic: false; why: 'no_result' | 'duplicate_result' | 'dmarc' | 'dkim' };

/** ASCII only: Unicode lowercasing would turn look-alikes (Kelvin sign) into ASCII. */
export const lower = (text: string) => text.replace(/[A-Z]+/g, (upper) => upper.toLowerCase());

const unquote = (text: string) =>
  text.startsWith('"') ? text.slice(1, -1).replace(/\\(.)/gs, '$1') : text;

/** A loop, not `/\.+$/`: that regex is quadratic on a long run of dots in attacker text. */
function withoutTrailingDots(text: string): string {
  let end = text.length;
  while (text[end - 1] === '.') end--;
  return text.slice(0, end);
}

/**
 * Splits a header value on the `;` outside comments and quoted strings (RFC 8601).
 * Comments become a space, quoted strings stay verbatim. `null` if a comment or
 * quoted string is not balanced: where an entry ends is then a guess.
 */
function splitResults(value: string): string[] | null {
  const parts: string[] = [];
  let part = '';
  let depth = 0;
  let quoted = false;

  for (let i = 0; i < value.length; i++) {
    const char = value[i];
    if (char === '\\' && (quoted || depth > 0)) {
      if (quoted) part += char + (value[i + 1] ?? '');
      i++;
    } else if (quoted) {
      part += char;
      quoted = char !== '"';
    } else if (char === '(') {
      if (depth === 0) part += ' ';
      depth++;
    } else if (char === ')') {
      if (depth === 0) return null;
      depth--;
    } else if (depth === 0) {
      if (char === ';') {
        parts.push(part);
        part = '';
      } else {
        part += char;
        quoted = char === '"';
      }
    }
  }

  if (quoted || depth > 0) return null;
  parts.push(part);
  return parts;
}

/**
 * The authserv-id a line claims. Lenient on purpose, it only feeds the duplicate
 * count: nothing after the id (which the sender can influence) can make it fail.
 */
function claimedId(value: string): string {
  let i = 0;
  let depth = 0;
  for (; i < value.length; i++) {
    const char = value[i];
    if (char === '\\' && depth > 0) i++;
    else if (char === '(') depth++;
    else if (char === ')' && depth > 0) depth--;
    else if (depth === 0 && !/\s/.test(char)) break;
  }
  const word = /^(?:"(?:\\.|[^"\\])*"|[^\s;("]*)/s.exec(value.slice(i))?.[0] ?? '';
  return withoutTrailingDots(lower(unquote(word)));
}

const AUTHSERV = /^\s*(?:"(?:\\.|[^"\\])*"|[^\s"]+)(?:\s+\d+)?\s*$/s;
const DMARC_ENTRY = /^\s*dmarc\s*(?:\/\s*\d+\s*)?=/i;
const DMARC_PASS = /^\s*dmarc\s*(?:\/\s*1\s*)?=\s*pass(?![^\s])/i;
const PROPERTY = /\s+([a-z0-9-]+(?:\s*\.\s*[a-z0-9-]+)*)\s*=\s*("(?:\\.|[^"\\])*"|[^\s"]+)/iy;

/** True only if the line holds exactly one dmarc entry: `pass` for `fromDomain`. */
function dmarcPasses(value: string, fromDomain: string): boolean {
  const parts = splitResults(value);
  if (!parts || !AUTHSERV.test(parts[0])) return false;

  const entries = parts.slice(1).filter((part) => DMARC_ENTRY.test(part));
  if (entries.length !== 1) return false;

  const entry = entries[0].trimEnd();
  const result = DMARC_PASS.exec(entry);
  if (!result) return false;

  const headerFrom: string[] = [];
  let at = result[0].length;
  while (at < entry.length) {
    PROPERTY.lastIndex = at;
    const property = PROPERTY.exec(entry);
    if (!property) return false;
    const name = lower(property[1].replace(/\s+/g, ''));
    if (name === 'header.from') headerFrom.push(lower(unquote(property[2])));
    else if (name !== 'reason' && !name.includes('.')) return false;
    at = PROPERTY.lastIndex;
  }

  return headerFrom.length === 1 && headerFrom[0] === fromDomain;
}

/** Whether a signature of `signingDomain` speaks for `fromDomain`: itself or a parent of it. */
export function isAligned(fromDomain: string, signingDomain: string): boolean {
  const from = lower(fromDomain);
  const signer = lower(signingDomain);
  return signer !== '' && (from === signer || from.endsWith(`.${signer}`));
}

/**
 * Whether a mail really comes from `fromDomain`. Needs both the verdict of our
 * mail server and an own DKIM pass; everything ambiguous is not authentic.
 */
export function judgeAuthenticity(input: {
  /**
   * Values of ALL Authentication-Results headers of the mail: what follows the
   * colon, without the header name, not RFC 2047 decoded. Folding may remain.
   */
  authResultsHeaders: string[];
  authservId: string;
  /** Domain of the From address. */
  fromDomain: string;
  /** From our own check with mailauth. */
  dkim: DkimVerdict[];
}): Authenticity {
  const id = withoutTrailingDots(lower(input.authservId));
  const fromDomain = lower(input.fromDomain);

  // The server does not remove forged lines, so a second one with its id voids both.
  const ours = id ? input.authResultsHeaders.filter((value) => claimedId(value) === id) : [];
  if (ours.length === 0) return { authentic: false, why: 'no_result' };
  if (ours.length > 1) return { authentic: false, why: 'duplicate_result' };
  if (!fromDomain || !dmarcPasses(ours[0], fromDomain)) return { authentic: false, why: 'dmarc' };

  const signed = input.dkim.some(({ domain, pass }) => pass && isAligned(fromDomain, domain));
  return signed ? { authentic: true } : { authentic: false, why: 'dkim' };
}
