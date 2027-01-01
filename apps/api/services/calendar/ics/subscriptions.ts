/**
 * The calendars of other services that a person added: by link or as a file.
 * Their entries are content of others and only ever shown to that person.
 */
import { createHash } from 'node:crypto';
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
import { type ParsedIcs, parseIcs } from './parseIcs.js';
import {
  cacheKey,
  insertSubscription,
  listSubscriptions,
  type StoredSubscription,
} from './subscriptionRepository.js';

const log = createLogger('calendarSubscriptions');

const CACHE_SECONDS = 15 * 60;
const FAILED_SECONDS = 2 * 60;
/** In place of the text: says only that the last fetch failed. */
const FAILED = 'failed';
/** Parsing blocks the process: for all calendars of one request together. */
const PARSE_BUDGET_MS = 3_000;
const PARSE_FILE_MS = 1_000;
/** Across everybody, oldest out first. */
const PARSED_BYTES_KEPT = 10 * 1024 * 1024;

/**
 * What reading a file gave, so the next view does not block the process again.
 * A subscription belongs to one person, so no result is ever shared.
 */
const parsedFiles = new Map<string, { parsed: ParsedIcs; bytes: number; expiry: NodeJS.Timeout }>();
let keptBytes = 0;

function drop(key: string): void {
  const held = parsedFiles.get(key);
  if (!held) return;
  clearTimeout(held.expiry);
  keptBytes -= held.bytes;
  parsedFiles.delete(key);
}

/** Roughly what it takes on the heap: two bytes a character and the objects around. */
const sizeOf = ({ entries }: ParsedIcs) =>
  entries.reduce(
    (sum, { key, title, start, end }) =>
      sum + 200 + 2 * (key.length + title.length + start.length + end.length),
    500
  );

function keep(id: string, parsed: ParsedIcs): void {
  drop(id);
  const held = {
    // A copy: titles and keys are slices of the file, and a slice keeps all of it.
    parsed: structuredClone(parsed),
    bytes: sizeOf(parsed),
    // Gone like the cached text, also when the calendar or account was deleted.
    expiry: setTimeout(drop, CACHE_SECONDS * 1000, id).unref(),
  };
  parsedFiles.set(id, held);
  keptBytes += held.bytes;
  for (const oldest of parsedFiles.keys()) {
    if (keptBytes <= PARSED_BYTES_KEPT) break;
    drop(oldest);
  }
}

async function cached(id: string): Promise<string | null> {
  try {
    const stored = await redisClient.get(cacheKey(id));
    if (typeof stored !== 'string') return null;
    if (stored === FAILED) return FAILED;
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

async function rememberFailure(id: string): Promise<void> {
  try {
    await redisClient.set(cacheKey(id), FAILED, { EX: FAILED_SECONDS });
  } catch {
    log.warn('could not cache a calendar', { subscriptionId: id });
  }
}

/** Null if the address did not answer a moment ago: it is not asked again yet. */
async function textOf(subscription: StoredSubscription): Promise<string | null> {
  const { id, kind } = subscription;
  if (kind === 'file') return decryptCredential(subscription.content_encrypted);
  const hit = await cached(id);
  if (hit !== null) return hit === FAILED ? null : hit;
  const text = await fetchIcs(decryptCredential(subscription.content_encrypted)).catch(
    async (error: unknown) => {
      await rememberFailure(id);
      throw error;
    }
  );
  await remember(id, text);
  return text;
}

export async function loadSubscriptions(
  userId: string,
  from: Date,
  to: Date
): Promise<{ entries: CalendarEntry[]; subscriptions: CalendarSubscription[] }> {
  const stored = await listSubscriptions(userId);
  // All at once, at most CALENDAR_MAX_SUBSCRIPTIONS: each link has its own time
  // limit, so a slow one never makes another look unavailable.
  const texts = await Promise.all(
    stored.map((subscription) =>
      textOf(subscription).catch((error: unknown) => {
        log.warn('calendar subscription not readable', {
          subscriptionId: subscription.id,
          // Only our own messages are known to be free of the address.
          ...(error instanceof IcsFetchError && { error: error.message }),
        });
        return null;
      })
    )
  );

  const entries: CalendarEntry[] = [];
  const subscriptions: CalendarSubscription[] = [];
  let budget = PARSE_BUDGET_MS;
  for (const [index, { id, name, kind }] of stored.entries()) {
    const text = texts[index]!;
    const view = { id, name, kind };
    if (text === null) {
      subscriptions.push({ ...view, status: 'unavailable' });
      continue;
    }
    const key = [
      id,
      from.getTime(),
      to.getTime(),
      createHash('sha256').update(text).digest('base64'),
    ].join(':');
    let parsed = parsedFiles.get(key)?.parsed;
    if (!parsed) {
      if (budget <= 0) {
        subscriptions.push({ ...view, status: 'incomplete' });
        continue;
      }
      // Parsing is synchronous: let waiting requests in between two files.
      await new Promise((resolve) => setImmediate(resolve));
      const allowed = Math.min(budget, PARSE_FILE_MS);
      const started = Date.now();
      try {
        parsed = parseIcs(text, { from, to }, allowed);
      } catch {
        subscriptions.push({ ...view, status: 'unavailable' });
        continue;
      } finally {
        budget -= Date.now() - started;
      }
      // A file cut short by what others used up gets its full time next time.
      if (parsed.complete || allowed === PARSE_FILE_MS) keep(key, parsed);
    }
    entries.push(
      ...parsed.entries.map(({ key: entryKey, ...entry }) => ({
        id: `subscription:${id}:${entryKey}`,
        source: 'subscription' as const,
        ...entry,
        path: null,
        calendarId: id,
        editable: false,
      }))
    );
    subscriptions.push({ ...view, status: parsed.complete ? 'ok' : 'incomplete' });
  }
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
