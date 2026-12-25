/**
 * The finished pictures of a free sharepic, kept with their draft for a day.
 *
 * The MCP widget has no session and hosts cap a tool result at about 150k
 * characters, so it cannot be handed the bytes. It gets an address instead
 * (`GET /api/thumbs/sharepic-frei/:id`): the id is random, long enough that
 * nobody guesses it, and gone once the entry expires.
 */
import { randomBytes } from 'node:crypto';

import { z } from 'zod';

import { getCachedJson, setCachedJson } from '../../../utils/redis/jsonCache.js';

const key = (id: string) => `mcp:sharepic-freehand-image:${id}`;

export const freehandImagePath = (id: string) => `/api/thumbs/sharepic-frei/${id}`;

/** The picture's id, or null when it could not be kept. */
export async function storeFreehandImage(jpeg: Buffer, ttlSeconds: number): Promise<string | null> {
  const id = randomBytes(24).toString('base64url');
  return (await setCachedJson(key(id), jpeg.toString('base64'), ttlSeconds)) ? id : null;
}

/** The JPEG; null for an unknown or expired id. */
export async function loadFreehandImage(id: string): Promise<Buffer | null> {
  if (!/^[\w-]{32}$/.test(id)) return null;
  const data = await getCachedJson(key(id), z.string());
  return data ? Buffer.from(data, 'base64') : null;
}
