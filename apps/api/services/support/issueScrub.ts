/**
 * Strips personal data from text that leaves for the public GitHub repo.
 *
 * Runs before the model sees a support thread, on the model's draft, and once
 * more on what the admin finally submits. The model is asked to anonymise too;
 * this is the part that does not depend on it listening.
 */
import { neutralizeGithubMentions } from '../../utils/githubMentions.js';

export interface IssuePerson {
  name: string | null;
  username: string | null;
  email: string | null;
}

/** Path prefixes whose next segment is a share token or a private resource id. */
const TOKEN_PREFIXES = [
  '/subtitler/share/',
  '/boards/public/',
  '/vorlagen/v/',
  '/share/',
  '/office/',
  '/docs/',
  '/erklaert/',
  '/podcast/',
  '/e/',
];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.[\p{L}]{2,}/gu;
const URL_IN_TEXT = /https?:\/\/[^\s<>()"'`]+/g;
const TRAILING_PUNCTUATION = /[.,;:!?]+$/;
const MIN_NAME_PART = 3;

/** Same URL without query, hash, share tokens and ids. */
export function scrubPageUrl(raw: string): string {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return '[invalid url]';
  }
  let path = url.pathname;
  const prefix = TOKEN_PREFIXES.find((p) => path.startsWith(p) && path.length > p.length);
  if (prefix) path = `${prefix}[redacted]`;
  path = path
    .split('/')
    .map((segment) => (UUID.test(segment) ? '[id]' : segment))
    .join('/');
  return `${url.origin}${path}`;
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Words of the placeholder itself; replacing them would turn „the user“ into „the the user“. */
const PLACEHOLDER_WORDS = /^(the|user)$/i;

/** Full name first, then its parts, longest first. */
function nameParts(person: IssuePerson): string[] {
  const full = (person.name ?? '').trim();
  const parts = [full, ...full.split(/\s+/), person.username ?? ''];
  return [
    ...new Set(parts.filter((p) => p.length >= MIN_NAME_PART && !PLACEHOLDER_WORDS.test(p))),
  ].sort((a, b) => b.length - a.length);
}

export function scrubIssueText(text: string, person: IssuePerson): string {
  let out = text.replace(URL_IN_TEXT, (match) => {
    const trailing = TRAILING_PUNCTUATION.exec(match)?.[0] ?? '';
    return scrubPageUrl(match.slice(0, match.length - trailing.length)) + trailing;
  });
  out = out.replace(EMAIL, '[email]');
  for (const part of nameParts(person)) {
    const pattern = new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(part)}(?![\\p{L}\\p{N}])`, 'giu');
    out = out.replace(pattern, 'the user');
  }
  out = out.replace(/the user(\s+the user)+/g, 'the user');
  return neutralizeGithubMentions(out);
}
