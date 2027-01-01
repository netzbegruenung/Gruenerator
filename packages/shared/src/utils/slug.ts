/**
 * Notebook slug helpers — Notion-style URLs.
 *
 *   "Wahlkampf 2026" + "Ab3xK9"  →  "wahlkampf-2026-Ab3xK9"
 *                                    └── name part ──┘└─id─┘
 *
 * The 6-char suffix is the stable identifier the backend resolves against;
 * the name prefix is cosmetic and updates whenever the notebook is renamed.
 */
import { slugifyName } from '@gruenerator/contracts';
import { customAlphabet } from 'nanoid';

const SUFFIX_LENGTH = 6;

// URL-safe alphabet without visually ambiguous chars (no 0/O, 1/l/I).
const SUFFIX_ALPHABET = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const nanoidSuffix = customAlphabet(SUFFIX_ALPHABET, SUFFIX_LENGTH);
const SUFFIX_RE = new RegExp(`-([${SUFFIX_ALPHABET}]{${SUFFIX_LENGTH}})$`);

// Lives in contracts so the site codec (contracts, no shared import) uses the same rule.
export { slugifyName };

/**
 * Generate a fresh 6-character slug suffix. nanoid's customAlphabet uses
 * rejection sampling on top of Web Crypto, so the output is uniformly
 * distributed across the alphabet (no modulo bias).
 */
export function generateSlugSuffix(): string {
  return nanoidSuffix();
}

/**
 * Same suffix from a caller-supplied random source — for React Native, where
 * Hermes has no `globalThis.crypto` and nanoid throws ("Property 'crypto'
 * doesn't exist"); the app passes `expo-crypto`'s `getRandomValues`. Bytes at
 * or above the largest multiple of the alphabet size are rejected, so the
 * result stays uniform like nanoid's.
 */
export function slugSuffixFrom(randomBytes: (count: number) => Uint8Array): string {
  const limit = 256 - (256 % SUFFIX_ALPHABET.length);
  let suffix = '';
  while (suffix.length < SUFFIX_LENGTH) {
    for (const byte of randomBytes(SUFFIX_LENGTH * 2)) {
      if (byte < limit) suffix += SUFFIX_ALPHABET[byte % SUFFIX_ALPHABET.length];
      if (suffix.length === SUFFIX_LENGTH) break;
    }
  }
  return suffix;
}

/**
 * Compose the final slug shown in the URL: `<slugified-name>-<suffix>`.
 */
export function buildNotebookSlug(name: string, suffix: string): string {
  return `${slugifyName(name)}-${suffix}`;
}

/**
 * Group variant of {@link buildNotebookSlug}: `<slugified-name>-<suffix>`
 * with a "gruppe" fallback for empty names. Resolution reuses the shared
 * {@link extractSlugSuffix} (the suffix shape is identical across resources).
 */
export function buildGroupSlug(name: string, suffix: string): string {
  return `${slugifyName(name, 'gruppe')}-${suffix}`;
}

/**
 * Video-project variant of {@link buildNotebookSlug}: `<slugified-title>-<suffix>`
 * with a "video" fallback. Resolution reuses the shared {@link extractSlugSuffix}.
 */
export function buildVideoProjectSlug(title: string, suffix: string): string {
  return `${slugifyName(title, 'video')}-${suffix}`;
}

/**
 * Chatbot variant of {@link buildNotebookSlug}: `<slugified-name>-<suffix>` with a "chatbot"
 * fallback. Public address `grsites.de/bot/<slug>`; resolution reuses {@link extractSlugSuffix}.
 */
export function buildChatbotSlug(name: string, suffix: string): string {
  return `${slugifyName(name, 'chatbot')}-${suffix}`;
}

/**
 * Chat-thread variant of {@link buildNotebookSlug}: `<slugified-title>-<suffix>`
 * with a "chat" fallback for untitled threads. Resolution reuses the shared
 * {@link extractSlugSuffix}.
 */
export function buildChatThreadSlug(title: string | null, suffix: string): string {
  return `${slugifyName(title ?? '', 'chat')}-${suffix}`;
}

/**
 * Pull the stable 6-char suffix back out of a slug. Returns null if the
 * input does not end in `-<6 alphabet chars>`. Callers should fall back
 * to UUID-style lookup when this returns null.
 */
export function extractSlugSuffix(slug: string): string | null {
  const match = SUFFIX_RE.exec(slug);
  return match?.[1] ?? null;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * What a share link carries as its key: the suffix of `<name>-<suffix>`, or the
 * uuid of a link from before the suffix. `null` means an identifier or a
 * mention — those resolve only against the caller's own lists, never on the
 * server, because they are unique only per owner (agents, recipes).
 */
export function shareLinkKey(slug: string): { slugSuffix: string } | { id: string } | null {
  if (UUID_RE.test(slug)) return { id: slug };
  const suffix = extractSlugSuffix(slug);
  return suffix ? { slugSuffix: suffix } : null;
}
