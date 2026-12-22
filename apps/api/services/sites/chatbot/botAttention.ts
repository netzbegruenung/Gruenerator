/**
 * Sagt der Inhaber*in eines Chatbots Bescheid, wenn er sie braucht: Tageslimit erreicht, oder mehr
 * als die Hälfte der Daumen eines Tages zeigt nach unten (ab `MIN_VOTES`). Höchstens einmal am Tag
 * je Chatbot (Redis `SET NX`); ohne Redis bleibt es still, lieber keine Nachricht als viele.
 */
import { createLogger } from '../../../utils/logger.js';
import { redisClient } from '../../../utils/redis/client.js';
import { createNotification } from '../../notifications/NotificationService.js';

import { type AvailableChatbot } from './botAccess.js';
import { chatbotSlug } from './siteChatbots.js';

const log = createLogger('chatbotAttention');

/** Ab so vielen Daumen an einem Tag zählt die Quote. */
export const MIN_VOTES = 10;

export type ChatbotAttentionReason = 'day_limit' | 'unhelpful';

/** Mehr als die Hälfte von mindestens `MIN_VOTES` Daumen zeigt nach unten. */
export function mostlyUnhelpful(helpful: number, notHelpful: number): boolean {
  const votes = helpful + notHelpful;
  return votes >= MIN_VOTES && notHelpful * 2 > votes;
}

const MESSAGES: Record<ChatbotAttentionReason, (name: string) => { title: string; body: string }> =
  {
    day_limit: (name) => ({
      title: `„${name}“ hat sein Tageslimit erreicht`,
      body: 'Heute beantwortet er keine Fragen mehr, morgen ist er wieder da.',
    }),
    unhelpful: (name) => ({
      title: `„${name}“ hilft heute vielen nicht`,
      body: 'Mehr als die Hälfte der Bewertungen war „nicht hilfreich“. Ergänze ein Notebook oder lege feste Antworten an.',
    }),
  };

function berlinDay(now: Date): string {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(now);
}

export async function notifyChatbotAttention(
  bot: AvailableChatbot,
  reason: ChatbotAttentionReason,
  now: Date = new Date()
): Promise<void> {
  if (!redisClient.isReady) return;
  try {
    const key = `chatbot:attention:${bot.row.id}:${berlinDay(now)}`;
    const first = await redisClient.set(key, reason, { NX: true, EX: 26 * 60 * 60 });
    if (first !== 'OK') return;
    const { title, body } = MESSAGES[reason](bot.row.name);
    await createNotification({
      userId: bot.ownerId,
      type: 'chatbot_attention',
      title,
      body,
      actionUrl: `/sites/chatbots/${encodeURIComponent(chatbotSlug(bot.row))}`,
      groupKey: `chatbot-${bot.row.id}-attention`,
      metadata: { chatbotId: bot.row.id, reason },
    });
  } catch (err) {
    log.warn(`[chatbotAttention] ${bot.row.id}: not notified`, err);
  }
}
