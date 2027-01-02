/**
 * The addresses a person forwards from. An address counts once its owner has
 * opened the link mailed to it, and it can be confirmed for one person only.
 * Neither address, token nor link may reach a log line.
 */
import { createHash, randomBytes } from 'node:crypto';

import { mailInboxAddSenderBodySchema, type MailInboxSender } from '@gruenerator/contracts';

import { PRIMARY_URL } from '../../config/domains.js';
import { getPostgresInstance } from '../../database/services/PostgresService.js';
import { redisClient } from '../../utils/redis/index.js';
import { sendMailInboxConfirmEmail } from '../email/emailService.js';
import { isRowId, isUniqueViolation } from '../trash/ownedRowTrash.js';

const MAX_SENDERS = 10;
const MAILS_PER_HOUR = 5;

export type AddSenderResult =
  | { ok: true; sender: MailInboxSender }
  | { ok: false; code: 'SENDER_TAKEN' | 'SENDER_LIMIT' | 'RATE_LIMITED' };

const normalise = (email: string): string => email.trim().toLowerCase();

const hashToken = (token: string): string => createHash('sha256').update(token).digest('hex');

/**
 * Counts one confirmation mail. Without Redis no mail goes out: this limit is
 * what keeps the door from mailing strangers at will.
 */
async function takeMailSlot(userId: string): Promise<boolean> {
  // A disconnected client queues commands instead of rejecting them.
  if (!redisClient.isReady) throw new Error('Mail-Eingang: rate limit unavailable');
  const key = `mail_inbox:confirm:${userId}`;
  // One MULTI: the counter can never exist without its expiry.
  const replies = await redisClient
    .multi()
    .set(key, '0', { NX: true, EX: 60 * 60 })
    .incr(key)
    .exec();
  return Number(replies[1]) <= MAILS_PER_HOUR;
}

export async function addSender(userId: string, email: string): Promise<AddSenderResult> {
  // The address goes into a To header; the schema admits exactly one plain address.
  const { email: address } = mailInboxAddSenderBodySchema.parse({ email: normalise(email) });
  const token = randomBytes(32).toString('base64url');

  const stored = await getPostgresInstance().transaction(
    async (client): Promise<AddSenderResult> => {
      // Serialises this person's calls, so the limit holds. NO KEY UPDATE leaves
      // inserts that merely reference the profile alone.
      await client.query('SELECT id FROM profiles WHERE id = $1 FOR NO KEY UPDATE', [userId]);
      const own = await client.query<{ id: string; email: string; confirmed_at: Date | null }>(
        'SELECT id, email, confirmed_at FROM mail_inbox_senders WHERE user_id = $1',
        [userId]
      );
      const existing = own.rows.find((row) => row.email === address);
      if (existing?.confirmed_at) {
        return { ok: true, sender: { id: existing.id, email: address, confirmed: true } };
      }
      if (!existing && own.rows.length >= MAX_SENDERS) return { ok: false, code: 'SENDER_LIMIT' };
      // Before the "taken" check, so that addresses cannot be probed without limit.
      if (!(await takeMailSlot(userId))) return { ok: false, code: 'RATE_LIMITED' };
      const taken = await client.query(
        'SELECT 1 FROM mail_inbox_senders WHERE email = $1 AND confirmed_at IS NOT NULL',
        [address]
      );
      if (taken.rows.length > 0) return { ok: false, code: 'SENDER_TAKEN' };

      const saved = await client.query<{ id: string }>(
        `INSERT INTO mail_inbox_senders (user_id, email, token_hash, token_expires_at)
         VALUES ($1, $2, $3, now() + interval '24 hours')
         ON CONFLICT (user_id, email) DO UPDATE
           SET token_hash = EXCLUDED.token_hash, token_expires_at = EXCLUDED.token_expires_at
         RETURNING id`,
        [userId, address, hashToken(token)]
      );
      return { ok: true, sender: { id: saved.rows[0]!.id, email: address, confirmed: false } };
    }
  );

  if (!stored.ok || stored.sender.confirmed) return stored;

  // After the commit, so the link is valid when it arrives.
  const sent = await sendMailInboxConfirmEmail({
    recipientEmail: address,
    confirmUrl: `${PRIMARY_URL}/mail-eingang?bestaetigen=${token}`,
  });
  if (!sent) throw new Error('Mail-Eingang: confirmation mail could not be sent');
  return stored;
}

/** `null` for a wrong, used or expired token, and when someone else confirmed first. */
export async function confirmSender(
  userId: string,
  token: string
): Promise<MailInboxSender | null> {
  try {
    // `transaction` keeps the pg error code; `query` would drop it.
    return await getPostgresInstance().transaction(async (client) => {
      const result = await client.query<{ id: string; email: string }>(
        `UPDATE mail_inbox_senders
            SET confirmed_at = now(), token_hash = NULL, token_expires_at = NULL
          WHERE user_id = $1 AND token_hash = $2 AND token_expires_at > now()
            AND confirmed_at IS NULL
          RETURNING id, email`,
        [userId, hashToken(token)]
      );
      const row = result.rows[0];
      return row ? { id: row.id, email: row.email, confirmed: true } : null;
    });
  } catch (error) {
    if (isUniqueViolation(error)) return null;
    throw error;
  }
}

export async function listSenders(userId: string): Promise<MailInboxSender[]> {
  return getPostgresInstance().query<MailInboxSender>(
    `SELECT id, email, confirmed_at IS NOT NULL AS confirmed FROM mail_inbox_senders
      WHERE user_id = $1 ORDER BY created_at, id`,
    [userId]
  );
}

/** False when the person has no sender with this id. */
export async function removeSender(userId: string, id: string): Promise<boolean> {
  if (!isRowId(id)) return false;
  const removed = await getPostgresInstance().query(
    'DELETE FROM mail_inbox_senders WHERE id = $1 AND user_id = $2 RETURNING id',
    [id, userId]
  );
  return removed.length > 0;
}

export async function isConfirmedSender(userId: string, email: string): Promise<boolean> {
  const row = await getPostgresInstance().queryOne(
    `SELECT 1 FROM mail_inbox_senders
      WHERE user_id = $1 AND email = $2 AND confirmed_at IS NOT NULL`,
    [userId, normalise(email)]
  );
  return row !== null;
}
