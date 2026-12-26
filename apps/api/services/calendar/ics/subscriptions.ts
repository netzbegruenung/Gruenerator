/**
 * The calendars of other services that a person added: by link or as a file.
 * Their entries are content of others and only ever shown to that person.
 */
import { gunzipSync, gzipSync } from 'node:zlib';

import {
  CALENDAR_MAX_FILE_BYTES,
  CALENDAR_MAX_SUBSCRIPTIONS,
  type CalendarEntry,
  type CalendarSubscription,
  type CalendarSubscriptionCreate,
} from '@gruenerator/contracts';

import { createLogger } from '../../../utils/logger.js';
import { redisClient } from '../../../utils/redis/index.js';
import { decryptCredential, encryptCredential } from '../../../utils/validation/encryption.js';

import { calendarAddress, fetchIcs, IcsFetchError } from './fetchIcs.js';
import { parseIcs } from './parseIcs.js';
import {
  cacheKey,
  insertSubscription,
  listSubscriptions,
  type StoredSubscription,
} from './subscriptionRepository.js';

const log = createLogger('calendarSubscriptions');

const CACHE_SECONDS = 15 * 60;
/** Below the time the calendar gives this source, so one slow link fails alone. */
const FETCH_DEADLINE_MS = 12_000;
const PARALLEL_FETCHES = 5;
/** Parsing blocks the process: for all calendars of one request together. */
const PARSE_BUDGET_MS = 3_000;
const PARSE_FILE_MS = 1_000;

async function cached(id: string): Promise<string | null> {
  try {
    const stored = await redisClient.get(cacheKey(id));
    if (typeof stored !== 'string') return null;
    return gunzipSync(Buffer.from(decryptCredential(stored), 'base64')).toString('utf8');
  } catch {
    return null;
  }
}

async function remember(id: string, text: string): Promise<void> {
  try {
    const packed = encryptCredential(gzipSync(text).toString('base64'));
    await redisClient.set(cacheKey(id), packed, { EX: CACHE_SECONDS });
  } catch {
    log.warn('could not cache a calendar', { subscriptionId: id });
  }
}

async function textOf(subscription: StoredSubscription, deadline: AbortSignal): Promise<string> {
  const { id, kind } = subscription;
  if (kind === 'file') return decryptCredential(subscription.content_encrypted);
  const hit = await cached(id);
  if (hit !== null) return hit;
  const text = await fetchIcs(decryptCredential(subscription.content_encrypted), deadline);
  await remember(id, text);
  return text;
}

export async function loadSubscriptions(
  userId: string,
  from: Date,
  to: Date
): Promise<{ entries: CalendarEntry[]; subscriptions: CalendarSubscription[] }> {
  const stored = await listSubscriptions(userId);
  const deadline = AbortSignal.timeout(FETCH_DEADLINE_MS);
  const texts: (string | null)[] = [];
  for (let i = 0; i < stored.length; i += PARALLEL_FETCHES) {
    texts.push(
      ...(await Promise.all(
        stored.slice(i, i + PARALLEL_FETCHES).map((subscription) =>
          textOf(subscription, deadline).catch((error: unknown) => {
            log.warn('calendar subscription not readable', {
              subscriptionId: subscription.id,
              // Only our own messages are known to be free of the address.
              ...(error instanceof IcsFetchError && { error: error.message }),
            });
            return null;
          })
        )
      ))
    );
  }

  const entries: CalendarEntry[] = [];
  let budget = PARSE_BUDGET_MS;
  const subscriptions = stored.map(({ id, name, kind }, index): CalendarSubscription => {
    const text = texts[index];
    const view = { id, name, kind };
    if (text === null) return { ...view, status: 'unavailable' };
    if (budget <= 0) return { ...view, status: 'incomplete' };
    const started = Date.now();
    try {
      const parsed = parseIcs(text, { from, to }, Math.min(budget, PARSE_FILE_MS));
      entries.push(
        ...parsed.entries.map(({ key, ...entry }) => ({
          id: `subscription:${id}:${key}`,
          source: 'subscription' as const,
          ...entry,
          path: null,
          calendarId: id,
        }))
      );
      return { ...view, status: parsed.complete ? 'ok' : 'incomplete' };
    } catch {
      return { ...view, status: 'unavailable' };
    } finally {
      budget -= Date.now() - started;
    }
  });
  return { entries, subscriptions };
}

type AddResult = Omit<CalendarSubscription, 'status'> | { status: 400 | 409; error: string };

/** Reads the calendar once before keeping it, so a wrong link or file is told at once. */
export async function addSubscription(
  userId: string,
  input: CalendarSubscriptionCreate
): Promise<AddResult> {
  const { kind, name } = input;
  let content: string;
  let text: string;
  if (kind === 'link') {
    const address = calendarAddress(input.url);
    if (!address) return { status: 400, error: 'Nur Adressen mit https:// oder webcal://' };
    content = address;
    try {
      text = await fetchIcs(address);
    } catch (error) {
      if (!(error instanceof IcsFetchError)) throw error;
      return { status: 400, error: error.userMessage };
    }
  } else {
    if (Buffer.byteLength(input.content) > CALENDAR_MAX_FILE_BYTES) {
      return { status: 400, error: 'Die Datei ist größer als 2 MB' };
    }
    content = text = input.content;
  }
  try {
    parseIcs(text, { from: new Date(), to: new Date() });
  } catch {
    return { status: 400, error: 'Die Kalenderdatei ist nicht lesbar' };
  }
  const id = await insertSubscription(userId, { name, kind, content });
  if (!id) {
    return { status: 409, error: `Höchstens ${CALENDAR_MAX_SUBSCRIPTIONS} Kalender` };
  }
  if (kind === 'link') await remember(id, text);
  return { id, name, kind };
}
