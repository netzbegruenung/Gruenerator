/**
 * Grenzen je Besucher*in (IP) und Chatbot: 20 Fragen am Tag, 5 in der Minute. Gezählt in Redis,
 * bewusst fail-closed: ohne Redis antwortet kein Chatbot, denn jede Frage kostet die Inhaber*in.
 * Die Tageslimits je Chatbot und je Inhaber*in zählt die Datenbank (`claimChatbotQuestion`).
 */
import { createHash } from 'node:crypto';

import { SITE_CHATBOT_LIMITS } from '@gruenerator/contracts';

import { createLogger } from '../../../utils/logger.js';
import { redisClient } from '../../../utils/redis/client.js';

const log = createLogger('siteChatbotLimits');

export type VisitorVerdict = 'ok' | 'day' | 'minute' | 'unavailable';

function berlinDay(now: Date): string {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(now);
}

async function bump(key: string, ttlSeconds: number): Promise<number> {
  const count = await redisClient.incr(key);
  if (count === 1) await redisClient.expire(key, ttlSeconds);
  return count;
}

export async function consumeVisitorQuestion(
  siteId: string,
  ip: string,
  now: Date = new Date()
): Promise<VisitorVerdict> {
  if (!redisClient.isReady) return 'unavailable';
  // The address itself never lands in Redis, only a hash bound to this Chatbot.
  const visitor = createHash('sha256').update(`${siteId}:${ip}`).digest('base64url').slice(0, 22);
  try {
    const minute = Math.floor(now.getTime() / 60_000);
    const perMinute = await bump(`site_chatbot:${siteId}:${visitor}:m:${minute}`, 65);
    if (perMinute > SITE_CHATBOT_LIMITS.perVisitorPerMinute) return 'minute';
    const perDay = await bump(
      `site_chatbot:${siteId}:${visitor}:d:${berlinDay(now)}`,
      26 * 60 * 60
    );
    if (perDay > SITE_CHATBOT_LIMITS.perVisitorPerDay) return 'day';
    return 'ok';
  } catch (err) {
    log.warn('[siteChatbotLimits] Redis error, refusing question:', err);
    return 'unavailable';
  }
}
