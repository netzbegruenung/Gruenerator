/**
 * Reading and trashing the mails a person received. Every statement is scoped to
 * the owner and to untrashed rows. The stored .eml names all recipients, so
 * neither it nor its file name is ever selected here.
 */
import {
  type MailInboxMessage,
  type MailInboxMessages,
  type MailInboxMessageSummary,
} from '@gruenerator/contracts';
import { extractSlugSuffix } from '@gruenerator/shared/utils';

import { type MailInboxMessageRow } from '../../database/schema/mailInbox.js';
import { getPostgresInstance } from '../../database/services/PostgresService.js';
import { isRowId } from '../trash/ownedRowTrash.js';

import { attachmentPath, safeDownloadName } from './mailFiles.js';

const PAGE_SIZE = 50;

type SummaryRow = Pick<
  MailInboxMessageRow,
  | 'id'
  | 'slug_suffix'
  | 'status'
  | 'reject_reason'
  | 'authentic'
  | 'spam_suspect'
  | 'from_address'
  | 'subject'
  | 'received_at'
> & { attachment_count: number };

const toSummary = (row: SummaryRow): MailInboxMessageSummary => ({
  id: row.id,
  slugSuffix: row.slug_suffix,
  status: row.status,
  rejectReason: row.reject_reason,
  from: row.from_address,
  subject: row.subject,
  receivedAt: row.received_at.toISOString(),
  attachmentCount: row.attachment_count,
  spamSuspect: row.spam_suspect,
  canConfirmSender:
    row.status === 'rejected' && row.reject_reason === 'sender_unconfirmed' && row.authentic,
});

// `<received_at, UTC with microseconds>_<id>`: a Date would round the microseconds away.
const CURSOR_RE = /^((?:19|20)\d\d-\d\d-\d\dT\d\d:\d\d:\d\d)\.\d{6}Z_([0-9a-f-]{36})$/;

/** `null` for anything Postgres could not read back as a timestamp and an id. */
function parseCursor(before: string): { at: string; id: string } | null {
  const match = CURSOR_RE.exec(before);
  if (!match) return null;
  const second = match[1]!;
  const id = match[2]!;
  const time = Date.parse(`${second}Z`);
  // The round trip refuses dates like 30 February, which `Date` rolls over.
  if (Number.isNaN(time) || new Date(time).toISOString().slice(0, 19) !== second) return null;
  if (!isRowId(id)) return null;
  return { at: before.slice(0, before.indexOf('_')), id };
}

/** Newest first. A cursor that cannot be read starts at the first page. */
export async function listMessages(
  userId: string,
  before: string | null
): Promise<MailInboxMessages> {
  const cursor = before ? parseCursor(before) : null;
  const rows = await getPostgresInstance().query<SummaryRow & { cursor_at: string }>(
    `SELECT m.id, m.slug_suffix, m.status, m.reject_reason, m.authentic, m.spam_suspect,
            m.from_address, m.subject, m.received_at,
            to_char(m.received_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')
              AS cursor_at,
            (SELECT count(*)::int FROM mail_inbox_attachments a WHERE a.message_id = m.id)
              AS attachment_count
       FROM mail_inbox_messages m
      WHERE m.user_id = $1 AND m.deleted_at IS NULL
        AND ($2::timestamptz IS NULL OR (m.received_at, m.id) < ($2::timestamptz, $3::uuid))
      ORDER BY m.received_at DESC, m.id DESC
      LIMIT $4`,
    [userId, cursor?.at ?? null, cursor?.id ?? null, PAGE_SIZE + 1]
  );
  const page = rows.slice(0, PAGE_SIZE);
  const last = page[page.length - 1];
  return {
    messages: page.map(toSummary),
    nextBefore: rows.length > PAGE_SIZE && last ? `${last.cursor_at}_${last.id}` : null,
  };
}

/**
 * `ref` is the slug suffix or a uuid; `null` for a missing, trashed or foreign mail alike.
 *
 * Unlike other resources a mail has no `<name>-<suffix>` slug: the name would be
 * its subject, somebody else's and often personal words, which must not reach
 * URLs, logs, analytics or the browser history.
 */
export async function getMessage(userId: string, ref: string): Promise<MailInboxMessage | null> {
  const id = isRowId(ref) ? ref : null;
  // Exactly a suffix: the helper reads the end of `-<ref>`, which must be all of it.
  const slugSuffix = !id && extractSlugSuffix(`-${ref}`) === ref ? ref : null;
  if (!id && !slugSuffix) return null;

  const db = getPostgresInstance();
  const row = await db.queryOne<
    SummaryRow & Pick<MailInboxMessageRow, 'to_address' | 'sent_at' | 'body_text'>
  >(
    `SELECT m.id, m.slug_suffix, m.status, m.reject_reason, m.authentic, m.spam_suspect,
            m.from_address, m.subject, m.received_at, m.to_address, m.sent_at, m.body_text,
            (SELECT count(*)::int FROM mail_inbox_attachments a WHERE a.message_id = m.id)
              AS attachment_count
       FROM mail_inbox_messages m
      WHERE m.user_id = $1 AND m.deleted_at IS NULL
        AND (m.id = $2::uuid OR m.slug_suffix = $3)`,
    [userId, id, slugSuffix]
  );
  if (!row) return null;

  // size_bytes is a BIGINT, which pg hands over as a string.
  const attachments = await db.query<{
    id: string;
    name: string;
    mime_type: string;
    size_bytes: string;
  }>(
    `SELECT a.id, a.name, a.mime_type, a.size_bytes
       FROM mail_inbox_attachments a
       JOIN mail_inbox_messages m ON m.id = a.message_id
      WHERE a.message_id = $1 AND m.user_id = $2 AND m.deleted_at IS NULL
      ORDER BY a.name, a.id`,
    [row.id, userId]
  );

  return {
    ...toSummary(row),
    to: row.to_address,
    sentAt: row.sent_at?.toISOString() ?? null,
    text: row.body_text,
    attachments: attachments.map((attachment) => ({
      id: attachment.id,
      // The page shows and saves it by this name: a bidi override would disguise it.
      name: safeDownloadName(attachment.name),
      mimeType: attachment.mime_type,
      sizeBytes: Number(attachment.size_bytes),
    })),
  };
}

export async function attachmentForDownload(
  userId: string,
  attachmentId: string
): Promise<{ path: string; name: string; sizeBytes: number } | null> {
  if (!isRowId(attachmentId)) return null;
  const row = await getPostgresInstance().queryOne<{
    id: string;
    name: string;
    size_bytes: string;
  }>(
    `SELECT a.id, a.name, a.size_bytes
       FROM mail_inbox_attachments a
       JOIN mail_inbox_messages m ON m.id = a.message_id
      WHERE a.id = $1 AND m.user_id = $2 AND m.status = 'accepted' AND m.deleted_at IS NULL`,
    [attachmentId, userId]
  );
  return row
    ? { path: attachmentPath(row.id), name: row.name, sizeBytes: Number(row.size_bytes) }
    : null;
}

/** False unless it is an own, accepted mail that is not in the Papierkorb yet. */
export async function trashMessage(userId: string, id: string): Promise<boolean> {
  if (!isRowId(id)) return false;
  const rows = await getPostgresInstance().query(
    `UPDATE mail_inbox_messages SET deleted_at = now()
      WHERE id = $1 AND user_id = $2 AND status = 'accepted' AND deleted_at IS NULL
      RETURNING id`,
    [id, userId]
  );
  return rows.length > 0;
}
