/**
 * A person's forwarding address: one active at a time, `<name>-<random>@domain`.
 * Retired local parts stay in the table and are never assigned again.
 */
import { generateSlugSuffix, slugifyName } from '@gruenerator/shared/utils';

import { getPostgresInstance } from '../../database/services/PostgresService.js';

import { mailInboxConfig, type MailInboxConfig } from './config.js';

// The suffix is lower-cased, so a collision on local_part is unlikely but possible.
const ATTEMPTS = 5;

export function buildLocalPart(displayName: string, suffix: string): string {
  return `${slugifyName(displayName, 'post', 30)}-${suffix.toLowerCase()}`;
}

function requireConfig(): MailInboxConfig {
  const config = mailInboxConfig();
  if (!config) throw new Error('Mail-Eingang is not configured');
  return config;
}

async function displayNameOf(userId: string): Promise<string> {
  const row = await getPostgresInstance().queryOne<{ display_name: string | null }>(
    'SELECT display_name FROM profiles WHERE id = $1',
    [userId]
  );
  return row?.display_name ?? '';
}

async function activeLocalPart(userId: string): Promise<string | null> {
  const row = await getPostgresInstance().queryOne<{ local_part: string }>(
    'SELECT local_part FROM mail_inbox_addresses WHERE user_id = $1 AND retired_at IS NULL',
    [userId]
  );
  return row?.local_part ?? null;
}

// DO NOTHING covers both unique keys: the local part, and one active row per person.
const INSERT_ADDRESS = `INSERT INTO mail_inbox_addresses (user_id, local_part) VALUES ($1, $2)
  ON CONFLICT DO NOTHING RETURNING local_part`;

export async function ensureAddress(userId: string): Promise<string> {
  const { domain } = requireConfig();
  const existing = await activeLocalPart(userId);
  if (existing) return `${existing}@${domain}`;

  const name = await displayNameOf(userId);
  for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
    const localPart = buildLocalPart(name, generateSlugSuffix());
    const created = await getPostgresInstance().queryOne(INSERT_ADDRESS, [userId, localPart]);
    if (created) return `${localPart}@${domain}`;
    // A concurrent call created the address first.
    const winner = await activeLocalPart(userId);
    if (winner) return `${winner}@${domain}`;
  }
  throw new Error('Could not assign a Mail-Eingang address');
}

export async function replaceAddress(userId: string): Promise<string> {
  const { domain } = requireConfig();
  const name = await displayNameOf(userId);

  const localPart = await getPostgresInstance().transaction(async (client) => {
    for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
      // Inside the loop: a concurrent call may have created an active row meanwhile.
      await client.query(
        'UPDATE mail_inbox_addresses SET retired_at = now() WHERE user_id = $1 AND retired_at IS NULL',
        [userId]
      );
      const candidate = buildLocalPart(name, generateSlugSuffix());
      const created = await client.query(INSERT_ADDRESS, [userId, candidate]);
      if (created.rows.length > 0) return candidate;
    }
    // Throwing rolls the retirement back.
    throw new Error('Could not assign a Mail-Eingang address');
  });

  return `${localPart}@${domain}`;
}

/** The person an active address belongs to; `null` for retired and foreign addresses. */
export async function ownerOfAddress(address: string): Promise<string | null> {
  const config = mailInboxConfig();
  if (!config) return null;
  const at = address.lastIndexOf('@');
  if (at < 1 || address.slice(at + 1).toLowerCase() !== config.domain.toLowerCase()) return null;
  const row = await getPostgresInstance().queryOne<{ user_id: string }>(
    'SELECT user_id FROM mail_inbox_addresses WHERE local_part = $1 AND retired_at IS NULL',
    [address.slice(0, at).toLowerCase()]
  );
  return row?.user_id ?? null;
}
