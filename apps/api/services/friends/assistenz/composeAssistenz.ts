/**
 * Groalas Tageslauf (Friend `assistenz`): das Tagesbriefing aus der eigenen
 * Arbeit der Person. Fakten setzt der Code (`composeBriefing`), EIN
 * Modellaufruf schreibt die Sätze um die Fakten; fällt er aus, geht das Briefing
 * mit festen Sätzen raus. Push, Mail und Ledger bekommen nur Anzahlen.
 *
 * Daneben die Hinweise: Funde setzt der Code (`finds`), ein zweiter Aufruf
 * (`hintLines`) schreibt je Fund oder schweigt. Sie sind Beiwerk — scheitert
 * ihr Teil, geht das Briefing trotzdem. Ihre Glocke nennt nur die Art.
 */
import { createLogger } from '../../../utils/logger.js';
import { runWithUsageContext } from '../../../utils/usageContext.js';
import { loadThreadTail } from '../friendInputs.js';
import { unopenedStreak } from '../friendLedger.js';
import { getFriendPrefs } from '../friendPrefs.js';

import { composeBriefing } from './composeBriefing.js';
import {
  lingeringCardFind,
  mentionFinds,
  overlapFinds,
  pollFinds,
  selectFinds,
  twoTimesFinds,
} from './finds.js';
import { loadDealtHints, loadMentions, loadOpenOwnPolls, loadRecentHints } from './hintInputs.js';
import { composeHintMessage, HINT_KIND_LABEL, writeHints } from './hintLines.js';
import { collectBriefingInputs } from './inputs.js';
import { generatePersonalLines } from './personalLines.js';

import type { FriendCompose, FriendHintBatch } from '../friendRun.types.js';
import type { HintVerdict } from './hintLines.js';
import type { BriefingInputs } from './types.js';
import type { FriendPrefsOf } from '@gruenerator/contracts';

const log = createLogger('briefing:assistenz');

const NOTHING = 'Nichts zu berichten';
/** So viele frühere Hinweise samt Bewertung sieht das Modell. */
const RECENT_HINTS = 8;

/** Eine Quelle der Funde, die scheitert, kostet nur ihre Funde. */
const orNone = <T>(label: string, read: Promise<T[]>): Promise<T[]> =>
  read.catch((error: unknown) => {
    log.warn(`${label} unavailable: ${(error as Error).message}`);
    return [];
  });

/** Die Funde des Tages. Was die Person ausgeschaltet hat, fehlt schon in `inputs`. */
async function findHints(
  inputs: BriefingInputs,
  prefs: FriendPrefsOf<'assistenz'>,
  day: string,
  now: Date
) {
  const { userId } = inputs;
  // Ohne den Ledger gäbe es Wiederholungen: dann lieber keine Funde.
  const dealt = await loadDealtHints(userId, day);
  const [mentions, polls] = await Promise.all([
    prefs.readBoards ? orNone('mentions', loadMentions(userId, now)) : [],
    prefs.readCalendar ? orNone('polls', loadOpenOwnPolls(userId, day)) : [],
  ]);
  const events = inputs.timedEvents ?? [];
  const card = lingeringCardFind(inputs.cards ?? [], inputs.cardHistory, dealt, day);
  const finds = selectFinds(
    [
      ...overlapFinds(events, day),
      ...twoTimesFinds(events, day),
      ...(card ? [card] : []),
      ...mentionFinds(mentions),
      ...pollFinds(polls, day),
    ],
    dealt,
    day
  );
  const recent = finds.length
    ? await orNone('recent hints', loadRecentHints(userId, RECENT_HINTS))
    : [];
  return { finds, recent };
}

/** Aus den Urteilen des Modells; ohne Urteil (`null`) wird nichts verbucht. */
function toBatch(verdicts: readonly HintVerdict[]): FriendHintBatch {
  const batch: FriendHintBatch = { posts: [], silent: [] };
  for (const { find, text, reason } of verdicts) {
    const { key, kind } = find;
    if (text === null) batch.silent.push({ key, kind, reason });
    else batch.posts.push({ key, kind, content: composeHintMessage(text, find) });
  }
  return batch;
}

const hintCount = (n: number): string => (n === 1 ? '1 Hinweis' : `${n} Hinweise`);

export const composeAssistenz: FriendCompose = async ({ userId, day, now, profile, thread }) => {
  const prefs = await getFriendPrefs(userId, 'assistenz');
  const [collected, tail, streak] = await Promise.all([
    collectBriefingInputs({ userId, profile, prefs, day, now }),
    loadThreadTail(thread.threadId),
    unopenedStreak(userId, 'assistenz', day),
  ]);
  const inputs = { ...collected, unopenedStreak: streak };
  const { finds, recent } = prefs.hints
    ? await findHints(inputs, prefs, day, now).catch((error: unknown) => {
        log.warn(`hints unavailable: ${(error as Error).message}`);
        return { finds: [], recent: [] };
      })
    : { finds: [], recent: [] };
  // Ohne Fakten gibt es nichts zu schreiben — kein Modell.
  const possible = composeBriefing(inputs, null, now) !== null;
  if (!possible && finds.length === 0) return { outcome: 'silent', reason: NOTHING };

  const metered = <T>(call: () => Promise<T>) =>
    runWithUsageContext({ req: { user: { id: userId } }, feature: 'briefing' }, call);
  const [personal, verdicts] = await Promise.all([
    possible ? metered(() => generatePersonalLines(inputs, now)) : null,
    finds.length
      ? metered(() =>
          writeHints(
            {
              finds,
              tone: prefs.tone,
              locale: inputs.locale,
              firstName: inputs.firstName,
              memoryLines: inputs.memoryLines,
              threadTail: tail.tail,
              recent,
            },
            day
          )
        )
      : null,
  ]);
  const batch = toBatch(verdicts ?? []);
  const written = batch.posts.length;
  const hasHints = written + batch.silent.length > 0;
  // Ob es ein Briefing gibt, hängt nur an den Fakten, nicht an der Prosa.
  const briefing = composeBriefing(inputs, personal, now);

  if (!briefing) {
    return {
      outcome: 'silent',
      reason: written ? hintCount(written) : NOTHING,
      ...(hasHints && {
        hints: {
          ...batch,
          expectedLast: tail.lastMessageId,
          // Funde stammen aus Kalender, Boards und Projekten.
          privateContent: written > 0,
          notice: written
            ? {
                title: `Groala hat ${written === 1 ? 'einen Hinweis' : 'zwei Hinweise'} für dich`,
                body: batch.posts.map((hint) => HINT_KIND_LABEL[hint.kind]).join(' · '),
                push: prefs.push,
              }
            : null,
        },
      }),
    };
  }

  const { title } = briefing;
  const counts = written ? `${briefing.counts} · ${hintCount(written)}` : briefing.counts;
  return {
    outcome: 'posted',
    reason: counts,
    content: briefing.markdown,
    refs: [],
    // Termine aus verbundenen Kalendern: wie markTaskThreadPrivate bei Aufgaben.
    ...((!!inputs.events?.length || written > 0) && { privateContent: true }),
    seen: briefing.seen,
    expectedLast: tail.lastMessageId,
    traits: { locale: profile.locale },
    ...(hasHints && { hints: batch }),
    toolResults: {
      followUpSuggestions: briefing.followUpSuggestions,
      briefing: briefing.card,
    },
    notice: {
      type: 'daily_briefing',
      title,
      body: counts,
      push: prefs.push,
      mail: prefs.email ? { title, message: counts, withSharepic: false } : null,
    },
  };
};
