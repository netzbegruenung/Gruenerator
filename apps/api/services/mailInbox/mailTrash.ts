/**
 * The end of a mail: the Papierkorb purge and account deletion. Trashing itself
 * is `trashMessage` in `messages.ts`. Both remove the stored files, whose names
 * must be read before the rows are gone. No mail data reaches an error message.
 */
import { getPostgresInstance } from '../../database/services/PostgresService.js';
import { isRowId, type OwnedTrashTable } from '../trash/ownedRowTrash.js';

import { deleteMessageFiles } from './mailFiles.js';

export const MAIL_INBOX_TRASH: OwnedTrashTable = {
  table: 'mail_inbox_messages',
  columns: 'id, subject',
};

/** `group_key` of the notification about a mail, whose title holds the subject. */
export const mailNotificationKey = (id: string): string => `mail-inbox:${id}`;

/**
 * Files first, then the row, unlike the other kinds: the row is the only record of
 * the file names, so a file that cannot be removed has to keep it. The purge then
 * throws and is tried again. The row lock makes a concurrent restore wait.
 */
export async function purgeMail(id: string, cutoff: Date | null): Promise<boolean> {
  if (!isRowId(id)) return false;
  return getPostgresInstance().transaction(async (client) => {
    const locked = await client.query<{ user_id: string; raw_file: string | null }>(
      `SELECT user_id, raw_file FROM mail_inbox_messages
        WHERE id = $1 AND deleted_at IS NOT NULL AND ($2::timestamptz IS NULL OR deleted_at < $2)
        FOR UPDATE`,
      [id, cutoff]
    );
    const row = locked.rows[0];
    if (!row) return false;
    const attachments = await client.query<{ id: string }>(
      'SELECT id FROM mail_inbox_attachments WHERE message_id = $1',
      [id]
    );
    await deleteMessageFiles(
      row.raw_file,
      attachments.rows.map((a) => a.id)
    );
    await client.query('DELETE FROM mail_inbox_messages WHERE id = $1 AND deleted_at IS NOT NULL', [
      id,
    ]);
    await client.query('DELETE FROM notifications WHERE user_id = $1 AND group_key = $2', [
      row.user_id,
      mailNotificationKey(id),
    ]);
    return true;
  });
}

/**
 * Account deletion: the rows cascade with the profile, their files do not. Every
 * mail of the person, trashed and rejected ones included.
 */
export async function deleteMailFilesOfUser(userId: string): Promise<void> {
  // Trashed rows are meant too; the trash guard wants the state named in the statement.
  const mails = await getPostgresInstance().query<{
    raw_file: string | null;
    attachment_ids: string[];
  }>(
    `SELECT m.raw_file,
            ARRAY(SELECT a.id::text FROM mail_inbox_attachments a WHERE a.message_id = m.id)
              AS attachment_ids
       FROM mail_inbox_messages m
      WHERE m.user_id = $1 AND (m.deleted_at IS NULL OR m.deleted_at IS NOT NULL)`,
    [userId]
  );
  const results = await Promise.allSettled(
    mails.map((mail) => deleteMessageFiles(mail.raw_file, mail.attachment_ids))
  );
  const failed = results.filter((result) => result.status === 'rejected');
  if (failed.length > 0) {
    const code = (failed[0]!.reason as { code?: unknown } | null)?.code ?? null;
    throw new Error(`Files of ${failed.length} mails not removed (code ${String(code)})`);
  }
}
