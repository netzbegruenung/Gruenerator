/**
 * Groalas Tageslauf (Friend `assistenz`): das Tagesbriefing aus der eigenen
 * Arbeit der Person. Fakten setzt der Code (`composeBriefing`), EIN
 * Modellaufruf schreibt die Sätze dazwischen; fällt er aus, geht das Briefing
 * mit festen Sätzen raus. Push, Mail und Ledger bekommen nur Anzahlen.
 */
import { runWithUsageContext } from '../../../utils/usageContext.js';
import { loadThreadTail } from '../friendInputs.js';
import { unopenedStreak } from '../friendLedger.js';
import { getFriendPrefs } from '../friendPrefs.js';

import { composeBriefing, recapAllowed } from './composeBriefing.js';
import { collectBriefingInputs } from './inputs.js';
import { generatePersonalLines } from './personalLines.js';

import type { FriendCompose } from '../friendRun.types.js';

const NOTHING = { outcome: 'silent', reason: 'Nichts zu berichten' } as const;

export const composeAssistenz: FriendCompose = async ({ userId, day, now, profile, thread }) => {
  const prefs = await getFriendPrefs(userId, 'assistenz');
  const [collected, tail, streak] = await Promise.all([
    collectBriefingInputs({ userId, profile, prefs, day, now }),
    loadThreadTail(thread.threadId),
    unopenedStreak(userId, 'assistenz', day),
  ]);
  const inputs = { ...collected, unopenedStreak: streak };
  // Ohne Fakten und ohne Rückblick gibt es nichts zu schreiben — kein Modell.
  if (!composeBriefing(inputs, null, now) && !recapAllowed(inputs)) return NOTHING;
  const personal = await runWithUsageContext(
    { req: { user: { id: userId } }, feature: 'briefing' },
    () => generatePersonalLines(inputs, now)
  );
  const briefing = composeBriefing(inputs, personal, now);
  if (!briefing) return NOTHING;

  const { title, counts } = briefing;
  return {
    outcome: 'posted',
    reason: counts,
    content: briefing.markdown,
    refs: briefing.refs,
    // Termine aus verbundenen Kalendern: wie markTaskThreadPrivate bei Aufgaben.
    ...(!!inputs.events?.length && { privateContent: true }),
    seen: briefing.seen,
    expectedLast: tail.lastMessageId,
    traits: { locale: profile.locale },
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
