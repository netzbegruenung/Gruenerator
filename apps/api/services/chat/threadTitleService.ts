/**
 * Thread Title Service
 *
 * Shared service for generating and updating chat thread titles.
 * Consolidates the identical updateThreadTitle + first-sentence heuristic
 * that was duplicated across chat controllers.
 *
 * Generates AI-powered German titles using Mistral-small via `aiText`.
 */

import { replaceVisualBlocksWithText } from '@gruenerator/contracts';
import { MAX_THREAD_TITLE_CHARS, clampThreadTitle } from '@gruenerator/shared/utils';
import { and, eq, isNull, or } from 'drizzle-orm';

import { chatThreads } from '../../database/schema/chat.js';
import { getDrizzleInstance } from '../../database/services/DrizzleService.js';
import { notTrashed } from '../../database/trash.js';
import { createLogger } from '../../utils/logger.js';
import { aiText } from '../ai/generate.js';

import { parseTags, saveTagsIfEmpty } from './threadTagService.js';

const log = createLogger('ThreadTitle');

/**
 * Titles that mean "not named yet". A thread created up front by the client's
 * `initialize()` carries NULL; `buildStreamContext` writes the placeholder when
 * the first message has no text of its own (e.g. only a pasted attachment).
 */
const PLACEHOLDER_TITLES = ['Neue Unterhaltung', 'Neuer Chat'];

/** Match a row that nobody has deliberately named. */
function unnamedCondition() {
  return or(
    isNull(chatThreads.title),
    eq(chatThreads.title, ''),
    ...PLACEHOLDER_TITLES.map((t) => eq(chatThreads.title, t))
  );
}

/**
 * A Drizzle error carries the query's parameters, here the title or the tags,
 * and callers log and report what they catch. So only the operation, the thread
 * id and the error's name and SQLSTATE travel on: no message, no `cause`.
 */
async function threadWrite<T>(
  operation: 'title' | 'tags',
  threadId: string,
  write: () => Promise<T>
): Promise<T> {
  try {
    return await write();
  } catch (error) {
    const { name, code, cause } = error as Error & { code?: string; cause?: { code?: string } };
    const state = cause?.code ?? code;
    throw new Error(
      `thread ${operation} write failed for thread ${threadId}: ${name}${state ? ` ${state}` : ''}`
    );
  }
}

/**
 * Does this thread still need a generated title?
 *
 * The gate for the server-side title pass. Reading the row is what makes that
 * pass safe to run on EVERY turn instead of only the first one.
 */
export async function threadNeedsTitle(threadId: string): Promise<boolean> {
  const db = getDrizzleInstance();
  const rows = await db
    .select({ title: chatThreads.title })
    .from(chatThreads)
    .where(and(eq(chatThreads.id, threadId), notTrashed(chatThreads), unnamedCondition()))
    .limit(1);
  return rows.length > 0;
}

/**
 * Write a generated title — but only while nobody has named the thread by hand.
 *
 * Two writers race here: this service and the user's own rename (`PATCH
 * /api/chat-service/threads`). An unconditional UPDATE let a late AI title
 * overwrite a rename the user had just typed. `replacing` is the escape hatch
 * for the one legitimate overwrite: the AI title replacing the fallback that
 * the same run wrote seconds earlier.
 *
 * Returns the title if it landed, null if another writer had won.
 */
export async function updateThreadTitleInDB(
  threadId: string,
  title: string,
  replacing?: string | null
): Promise<string | null> {
  const db = getDrizzleInstance();
  const claim = replacing
    ? or(unnamedCondition(), eq(chatThreads.title, replacing))
    : unnamedCondition();
  const rows = await threadWrite('title', threadId, () =>
    db
      .update(chatThreads)
      .set({ title, updated_at: new Date() })
      .where(and(eq(chatThreads.id, threadId), claim))
      .returning({ id: chatThreads.id })
  );
  return rows.length > 0 ? title : null;
}

// Salutations that often start a German letter/email/post and make a poor
// thread title. When matched at the start of a sentence we skip it and try
// the next sentence.
const SALUTATION_PATTERNS = [
  /^liebe[*r]?\s/i,
  /^liebes\s/i,
  /^sehr\s+geehrte[r]?\s/i,
  /^hallo\b/i,
  /^guten\s+(tag|morgen|abend)\b/i,
  /^moin\b/i,
];

/**
 * German month names, spelled out or abbreviated. Used to tell a date apart
 * from markdown syntax: "30. Juni …" is a date, "30. Punkt der Tagesordnung"
 * is a numbered list item.
 */
const MONTH = '(?:jan|feb|mär|maer|mar|apr|mai|jun|jul|aug|sep|okt|nov|dez)';

/** `. ` that ends a sentence — not the dot of an ordinal ("30. Juni"). */
const SENTENCE_END = new RegExp(`(?<=[^\\d][.!?])\\s|(?<=\\d[.!?])\\s(?!${MONTH})`, 'i');

function stripMarkdown(input: string): string {
  return (
    input
      .replace(/\*\*/g, '')
      .replace(/__/g, '')
      .replace(/(^|\s)[*_]([^*_\s][^*_]*)[*_](?=\s|$|[.,;:!?])/g, '$1$2')
      .replace(/`/g, '')
      .replace(/^\s*#+\s+/, '')
      .replace(/^\s*>\s+/, '')
      .replace(/^\s*[-*+]\s+/, '')
      // Numbered list marker — but a leading date ("30. Juni …") is not one.
      .replace(new RegExp(`^\\s*\\d+\\.\\s+(?!${MONTH})`, 'i'), '')
      .trim()
  );
}

const ARTICLE = '(?:einen|eine|ein|den|die|das)?\\s*';

// Openers that push the actual topic out of the visible part of the title
// ("Kannst du mir bitte den Antrag …" → "Antrag …").
//
// The imperative comes last on purpose: "Bitte erstelle eine Stellenanzeige"
// only reaches it after `^bitte\s+` has run. Listed are only forms that are
// not also a German noun in the same spelling — "Suche", "Plane" and "Frage"
// stay, because stripping them would eat the topic itself.
const LEAD_IN_PATTERNS = [
  new RegExp(`^(?:kannst|könntest|würdest)\\s+du\\s+(?:mir\\s+)?(?:bitte\\s+)?${ARTICLE}`, 'i'),
  new RegExp(`^ich\\s+(?:möchte|brauche|hätte\\s+gerne)\\s+${ARTICLE}`, 'i'),
  new RegExp(`^bitte\\s+${ARTICLE}`, 'i'),
  new RegExp(
    '^(?:erstelle|schreibe?|verfasse|formuliere|entwirf|generiere|erzeuge|analysiere|' +
      'recherchiere|erkläre|übersetze|beschreibe|überarbeite|optimiere|korrigiere|ergänze|fasse)' +
      `\\s+(?:mir\\s+|uns\\s+)?(?:bitte\\s+)?${ARTICLE}`,
    'i'
  ),
];

/** More words than this is a sentence, not a title — reject it. */
const MAX_AI_TITLE_WORDS = 6;

/**
 * German titles start with a capital; the user messages the fallback reads
 * often do not ("erstelle eine stellenanzeige" → "Stellenanzeige").
 */
function capitalizeFirst(text: string): string {
  const [firstWord = ''] = text.split(/\s/);
  // A word that already carries a capital is spelled that way on purpose —
  // "iPhone-Vergleich" must not become "IPhone-Vergleich".
  if (/[A-ZÄÖÜ]/.test(firstWord)) return text;
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/**
 * Extract a fallback title from the user's message using the first-sentence
 * heuristic.
 *
 * Reads the *question*, not the answer: the answer's first sentence is prose
 * about the topic, the question is the topic. Sanitises markdown, salutations
 * (`Liebe Freundinnen…`), politeness lead-ins and literal newlines.
 */
export function extractFallbackTitle(text: string, hasImage?: boolean): string | null {
  if (text && text.length > 5) {
    const collapsed = text.replace(/\s+/g, ' ').trim();
    const sentences = collapsed.split(SENTENCE_END).filter((s) => s && s.length > 0);

    for (const raw of sentences) {
      let cleaned = stripMarkdown(raw).trim();
      if (SALUTATION_PATTERNS.some((re) => re.test(cleaned))) continue;
      for (const re of LEAD_IN_PATTERNS) cleaned = cleaned.replace(re, '');
      cleaned = cleaned.trim();
      if (cleaned.length < 6) continue;
      const trimmed = cleaned.replace(/[.!?]+$/, '');
      return capitalizeFirst(clampThreadTitle(trimmed));
    }
  }
  if (hasImage) {
    return 'Generiertes Bild';
  }
  return null;
}

/**
 * Normalise an AI title, or reject it (null) so the fallback stays.
 *
 * Two questions, deliberately answered differently. *Is this a title at all?*
 * — too few characters, more than `MAX_AI_TITLE_WORDS` words, or sentence
 * punctuation inside: reject, the fallback is the better name. *Is it too
 * long?* — clamp it, the way the fallback is clamped.
 *
 * Length used to reject too, and that was wrong for German: the prompt asks
 * for a 2-4 word nominal phrase, and two compound nouns spend the whole budget
 * ("Sharepic Stellenanzeige Wahlkampfmanagement" is 43 characters in 3 words).
 * A well-formed title was thrown away for a lowercase imperative fallback that
 * the same prompt forbids. See #3400.
 */
export function normalizeAiTitle(raw: string | null | undefined): string | null {
  const firstLine = (raw || '').split('\n')[0] ?? '';
  const title = firstLine
    .trim()
    .replace(/^["'„»]|["'“«]$/g, '')
    .replace(/[.!?:;,]+$/, '')
    .trim();

  if (title.length < 3) return null;
  if (title.split(/\s+/).length > MAX_AI_TITLE_WORDS) return null;
  if (SENTENCE_END.test(title)) return null;
  return clampThreadTitle(title);
}

const TITLE_PROMPT = `Du benennst einen Chat-Thread für eine schmale Seitenleiste.
Gib in der ERSTEN Zeile eine deutsche Nominalphrase aus 2-4 Wörtern aus, die das Thema benennt — wie eine Überschrift, kein Satz.
In der ZWEITEN Zeile 2 bis 4 kurze deutsche Schlagwörter (Themen) als JSON-Array, kleingeschrieben, je höchstens 2 Wörter.
Regeln für den Titel:
- Kein Verb im Imperativ ("Recherchiere …" → "Recherche …"), keine Anrede, keine Füllwörter.
- Höchstens ${MAX_THREAD_TITLE_CHARS} Zeichen, kein Punkt am Ende, keine Anführungszeichen.
- Deutsche Komposita sind lang: lieber ein Wort weniger als über das Limit.
Antworte NUR mit diesen zwei Zeilen.

Beispiele (Nutzerfrage, dann deine Antwort):
"Kannst du mir bitte den Stand der E-Auto-Förderung recherchieren?"
E-Auto-Förderung Stand
["e-auto","förderung"]

"Fasse die Protokolle vom 30. Juni und 1. Juli zusammen"
Protokolle Juni/Juli
["protokoll","sitzung"]

"erstelle eine stellenanzeige als sharepic. stellenanzeige ist wahlkampfmanagement"
Sharepic Stellenanzeige
["stellenanzeige","wahlkampf","sharepic"]`;

const nameOf = (err: unknown) => (err instanceof Error ? err.name : typeof err);

/**
 * Generate a thread title: writes fallback immediately, then fires off an AI call
 * to generate a better title asynchronously. The same call returns the thread's
 * tags (second line), so a new thread costs one model call, not two.
 *
 * Returns the fallback that reached the database, so a caller answering a
 * request can hand the client the title the sidebar will actually show. Null
 * means no title was written — no usable text, or the thread was renamed.
 */
export async function generateThreadTitle(
  threadId: string,
  userMessage: string,
  assistantResponse: string,
  options?: {
    imageGenerated?: boolean;
    /** Resolve only after the AI title and tags are stored. The post-response
     *  path embeds the thread for recall afterwards and wants both in it; a
     *  route answering a request leaves this off and returns after the
     *  fallback. */
    waitForAi?: boolean;
    /** Runs once the AI title and tags are stored (or were given up), without
     *  making the caller wait. Not called when null is returned. */
    onAiSettled?: () => void;
  }
): Promise<string | null> {
  log.info(`[ThreadTitle] generateThreadTitle called`, {
    threadId,
    userMessageLen: userMessage?.length ?? 0,
    assistantResponseLen: assistantResponse?.length ?? 0,
    imageGenerated: options?.imageGenerated,
  });

  // A visual block at the top of an answer would otherwise name the thread "bars {…".
  const assistantText = replaceVisualBlocksWithText(assistantResponse);
  const fallback =
    extractFallbackTitle(userMessage, options?.imageGenerated) ??
    extractFallbackTitle(assistantText, options?.imageGenerated);
  // Neither the message, the answer nor the title derived from them is logged.
  log.info(`[ThreadTitle] extractFallbackTitle result: length ${fallback?.length ?? 0}`);

  if (!fallback || fallback.length <= 3) {
    log.warn(`[ThreadTitle] Skipping — fallback is null/too short (threadId=${threadId})`);
    return null;
  }

  // Write fallback title immediately so sidebar has a name right away
  const written = await updateThreadTitleInDB(threadId, fallback);
  if (!written) {
    log.info(`[ThreadTitle] Thread ${threadId} was already named — leaving it alone`);
    return null;
  }
  log.info(`[ThreadTitle] Fallback title written to DB for ${threadId} (${fallback.length} chars)`);

  // Fire-and-forget AI title generation
  const userSnippet = userMessage.slice(0, 300);
  const assistantSnippet = assistantText.slice(0, 500);

  log.info(`[ThreadTitle] Sending AI worker request for ${threadId}`, {
    userSnippetLen: userSnippet.length,
    assistantSnippetLen: assistantSnippet.length,
  });

  const refinement = aiText({
    lane: 'chat_thread_title',
    pinned: 'trivial',
    system: TITLE_PROMPT,
    prompt: `Nutzerfrage: ${userSnippet}\nAntwort: ${assistantSnippet}`,
    // Length lives in TITLE_PROMPT, not in the cap: a reasoning model's hidden
    // thinking counts against max_tokens, and a tight cap made it return empty.
    maxOutputTokens: 8000,
    temperature: 0.3,
  })
    .then(async (content: string) => {
      log.info(`[ThreadTitle] AI worker response for ${threadId}:`, {
        length: content.length,
      });
      // Tags are stored apart from the title: a failed tag write must not
      // cost the thread its AI title, as it could not when they were two calls.
      const tags = parseTags(content);
      const tagsSaved =
        tags.length > 0
          ? threadWrite('tags', threadId, () => saveTagsIfEmpty(threadId, tags)).catch(
              (err: Error) => log.warn(`[ThreadTitle] ${err.message}`)
            )
          : null;
      const aiTitle = normalizeAiTitle(content);

      if (aiTitle) {
        // `fallback` as `replacing`: this is the one overwrite that is allowed
        // — our own fallback from a moment ago, never a manual rename.
        await updateThreadTitleInDB(threadId, aiTitle, fallback);
        log.info(`[ThreadTitle] AI title written to DB for ${threadId} (${aiTitle.length} chars)`);
      } else {
        log.warn(`[ThreadTitle] AI title rejected for ${threadId}, keeping fallback`);
      }
      await tagsSaved;
    })
    .catch((err: unknown) => {
      // Only the name: a provider error may quote the prompt.
      log.warn(`[ThreadTitle] AI worker FAILED for ${threadId}, keeping fallback: ${nameOf(err)}`);
    });
  const { onAiSettled } = options ?? {};
  if (onAiSettled) void refinement.then(onAiSettled);
  if (options?.waitForAi) await refinement;

  return fallback;
}
