/**
 * Grenzen je Besucher*in: 20 Fragen am Tag und 5 in der Minute je Chatbot, 60 am Tag über alle
 * Chatbots; dazu 30 Fragen in der Minute je Chatbot von allen zusammen (viele Adressen, ein Ziel). Gezählt in Redis, bewusst fail-closed: ohne Redis antwortet kein Chatbot, denn jede
 * Frage kostet die Inhaber*in. Die Tageslimits je Chatbot, je Inhaber*in und für die ganze Instanz
 * zählt die Datenbank (`claimChatbotQuestion`).
 */
import { createHash } from 'node:crypto';
import { isIPv6 } from 'node:net';

import { SITE_CHATBOT_LIMITS } from '@gruenerator/contracts';

import { createLogger } from '../../../utils/logger.js';
import { redisClient } from '../../../utils/redis/client.js';

const log = createLogger('siteChatbotLimits');

export type VisitorVerdict = 'ok' | 'day' | 'minute' | 'botMinute' | 'unavailable';

function berlinDay(now: Date): string {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(now);
}

/**
 * One visitor = one IPv4 address or one IPv6 /64: a single connection usually gets a whole /64,
 * and counting single IPv6 addresses would hand out fresh limits with every address change.
 */
export function visitorAddress(ip: string): string {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
  if (mapped?.[1]) return mapped[1];
  if (!isIPv6(ip)) return ip;
  const [head = '', tail = ''] = ip.toLowerCase().split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const groups = ip.includes('::')
    ? [...left, ...Array<string>(8 - left.length - right.length).fill('0'), ...right]
    : left;
  return `${groups
    .slice(0, 4)
    .map((g) => g.replace(/^0+(?=.)/, ''))
    .join(':')}::/64`;
}

async function bump(key: string, ttlSeconds: number): Promise<number> {
  const count = await redisClient.incr(key);
  if (count === 1) await redisClient.expire(key, ttlSeconds);
  return count;
}

function hashed(value: string): string {
  return createHash('sha256').update(value).digest('base64url').slice(0, 22);
}

export async function consumeVisitorQuestion(
  chatbotId: string,
  ip: string,
  now: Date = new Date()
): Promise<VisitorVerdict> {
  if (!redisClient.isReady) return 'unavailable';
  // The address itself never lands in Redis, only hashes.
  const address = visitorAddress(ip);
  const visitor = hashed(`${chatbotId}:${address}`);
  const day = berlinDay(now);
  const dayTtl = 26 * 60 * 60;
  try {
    const minute = Math.floor(now.getTime() / 60_000);
    const perMinute = await bump(`chatbot:${chatbotId}:${visitor}:m:${minute}`, 65);
    if (perMinute > SITE_CHATBOT_LIMITS.perVisitorPerMinute) return 'minute';
    const botMinute = await bump(`chatbot:${chatbotId}:burst:${minute}`, 65);
    if (botMinute > SITE_CHATBOT_LIMITS.perBotPerMinute) return 'botMinute';
    const perDay = await bump(`chatbot:${chatbotId}:${visitor}:d:${day}`, dayTtl);
    if (perDay > SITE_CHATBOT_LIMITS.perVisitorPerDay) return 'day';
    const allBots = await bump(`chatbot:all:${hashed(address)}:d:${day}`, dayTtl);
    if (allBots > SITE_CHATBOT_LIMITS.perVisitorAllBotsPerDay) return 'day';
    return 'ok';
  } catch (err) {
    log.warn('[siteChatbotLimits] Redis error, refusing question:', err);
    return 'unavailable';
  }
}

/**
 * Ein Daumen je Besucher*in: eigene Zähler, damit er weder die Fragenlimits berührt noch von ihnen
 * gesperrt wird. Wie bei Fragen fail-closed ohne Redis.
 */
export async function consumeVisitorVote(
  chatbotId: string,
  ip: string,
  now: Date = new Date()
): Promise<'ok' | 'limit' | 'unavailable'> {
  if (!redisClient.isReady) return 'unavailable';
  const visitor = hashed(`${chatbotId}:${visitorAddress(ip)}`);
  try {
    const minute = Math.floor(now.getTime() / 60_000);
    const perMinute = await bump(`chatbot:${chatbotId}:${visitor}:vm:${minute}`, 65);
    if (perMinute > SITE_CHATBOT_LIMITS.votesPerVisitorPerMinute) return 'limit';
    const perDay = await bump(`chatbot:${chatbotId}:${visitor}:vd:${berlinDay(now)}`, 26 * 60 * 60);
    return perDay > SITE_CHATBOT_LIMITS.votesPerVisitorPerDay ? 'limit' : 'ok';
  } catch (err) {
    log.warn('[siteChatbotLimits] Redis error, refusing vote:', err);
    return 'unavailable';
  }
}

/**
 * Probefragen der Inhaber*in im Editor: je Person, nicht je Chatbot, damit mehrere Chatbots keine
 * eigenen Kontingente ergeben. Wie bei Besucherfragen fail-closed ohne Redis.
 */
export async function consumeOwnerTrial(
  userId: string,
  now: Date = new Date()
): Promise<'ok' | 'minute' | 'day' | 'unavailable'> {
  if (!redisClient.isReady) return 'unavailable';
  try {
    const minute = Math.floor(now.getTime() / 60_000);
    const perMinute = await bump(`chatbot:trial:${userId}:m:${minute}`, 65);
    if (perMinute > SITE_CHATBOT_LIMITS.trialsPerMinute) return 'minute';
    const perDay = await bump(`chatbot:trial:${userId}:d:${berlinDay(now)}`, 26 * 60 * 60);
    return perDay > SITE_CHATBOT_LIMITS.trialsPerDay ? 'day' : 'ok';
  } catch (err) {
    log.warn('[siteChatbotLimits] Redis error, refusing trial:', err);
    return 'unavailable';
  }
}

/**
 * Ein Platz unter den gleichzeitig laufenden Antworten eines Chatbots (`runningPerBot`). Wer einen
 * bekommt, gibt ihn mit `releaseBotSlot` zurück, sobald die Antwort steht oder abbricht; der Zähler
 * verfällt nach zwei Minuten von selbst, falls ein Prozess dazwischen stirbt. Fail-closed wie die
 * übrigen Grenzen.
 */
const RUNNING_TTL_SECONDS = 120;

const runningKey = (chatbotId: string) => `chatbot:${chatbotId}:running`;

export async function acquireBotSlot(chatbotId: string): Promise<'ok' | 'busy' | 'unavailable'> {
  if (!redisClient.isReady) return 'unavailable';
  try {
    const key = runningKey(chatbotId);
    const running = await redisClient.incr(key);
    await redisClient.expire(key, RUNNING_TTL_SECONDS);
    if (running <= SITE_CHATBOT_LIMITS.runningPerBot) return 'ok';
    await redisClient.decr(key);
    return 'busy';
  } catch (err) {
    log.warn('[siteChatbotLimits] Redis error, refusing question:', err);
    return 'unavailable';
  }
}

export async function releaseBotSlot(chatbotId: string): Promise<void> {
  try {
    await redisClient.decr(runningKey(chatbotId));
  } catch (err) {
    log.warn('[siteChatbotLimits] could not release a running slot:', err);
  }
}
