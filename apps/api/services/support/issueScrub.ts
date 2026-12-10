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
  '/join-group/',
  '/e/',
];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.[\p{L}]{2,}/gu;
const URL_IN_TEXT = /https?:\/\/[^\s<>()"'`]+/g;
/** A path written without a host, e.g. „siehe /e/abc123“. */
const PATH_IN_TEXT = /(^|[\s("'`])(\/[\w\-.~%/]+)/g;
/** Long random-looking segment on a route we do not know: treat as a token. */
const TOKEN_LIKE = /^(?=.*\d)[A-Za-z0-9_-]{16,}$/;
const TRAILING_PUNCTUATION = /[.,;:!?]+$/;
const MIN_NAME_PART = 3;

/** Path with share tokens, ids and token-like segments replaced. */
export function scrubPath(raw: string): string {
  let path = raw;
  try {
    path = decodeURIComponent(path);
  } catch {
    // keep the raw path; a broken escape is no reason to skip the scrub
  }
  path = path.replace(/\/{2,}/g, '/');
  const lower = path.toLowerCase();
  const prefix = TOKEN_PREFIXES.find((p) => lower.startsWith(p) && lower.length > p.length);
  if (prefix) return `${prefix}[redacted]`;
  return path
    .split('/')
    .map((segment) =>
      UUID.test(segment) ? '[id]' : TOKEN_LIKE.test(segment) ? '[redacted]' : segment
    )
    .join('/');
}

/** Same URL without query, hash, share tokens and ids. */
export function scrubPageUrl(raw: string): string {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return '[invalid url]';
  }
  return `${url.origin}${scrubPath(url.pathname)}`;
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Words of the placeholder itself; replacing them would turn „the user“ into „the the user“. */
const PLACEHOLDER_WORDS = /^(the|user)$/i;

/** Full name first, then its parts, longest first. */
function nameParts(person: IssuePerson): string[] {
  const full = (person.name ?? '').trim();
  const parts = [full, ...full.split(/[\s-]+/), person.username ?? ''];
  return [
    ...new Set(parts.filter((p) => p.length >= MIN_NAME_PART && !PLACEHOLDER_WORDS.test(p))),
  ].sort((a, b) => b.length - a.length);
}

export function scrubIssueText(text: string, person: IssuePerson): string {
  let out = text.replace(URL_IN_TEXT, (match) => {
    const trailing = TRAILING_PUNCTUATION.exec(match)?.[0] ?? '';
    return scrubPageUrl(match.slice(0, match.length - trailing.length)) + trailing;
  });
  out = out.replace(PATH_IN_TEXT, (_m, lead: string, path: string) => lead + scrubPath(path));
  out = out.replace(EMAIL, '[email]');
  for (const part of nameParts(person)) {
    const pattern = new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(part)}(?![\\p{L}\\p{N}])`, 'giu');
    out = out.replace(pattern, 'the user');
  }
  out = out.replace(/the user(\s+the user)+/g, 'the user');
  return neutralizeGithubMentions(out);
}
