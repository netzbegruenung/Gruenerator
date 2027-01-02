/**
 * The end of a mail: the Papierkorb purge and account deletion. Trashing itself
 * is `trashMessage` in `messages.ts`. Both remove the stored files, whose names
 * must be read before the rows are gone. No mail data reaches an error message.
 */
import { getPostgresInstance } from '../../database/services/PostgresService.js';
import { deleteTrashedRow, type OwnedTrashTable, purgeSideStore } from '../trash/ownedRowTrash.js';

import { deleteMessageFiles } from './mailFiles.js';

export const MAIL_INBOX_TRASH: OwnedTrashTable = {
  table: 'mail_inbox_messages',
  columns: 'id, subject',
};

export async function purgeMail(id: string, cutoff: Date | null): Promise<boolean> {
  const attachments = await getPostgresInstance().query<{ id: string }>(
    `SELECT a.id FROM mail_inbox_attachments a
       JOIN mail_inbox_messages m ON m.id = a.message_id
      WHERE a.message_id = $1 AND m.deleted_at IS NOT NULL`,
    [id]
  );
  const row = await deleteTrashedRow<{ id: string; raw_file: string | null }>(
    MAIL_INBOX_TRASH,
    id,
    cutoff,
    'id, raw_file'
  );
  if (!row) return false;
  await purgeSideStore('mail_inbox_message', id, 'mail_files', () =>
    deleteMessageFiles(
      row.raw_file,
      attachments.map((a) => a.id)
    )
  );
  return true;
}

/**
 * Account deletion: the rows cascade with the profile, their files do not. Every
 * mail of the person, trashed and rejected ones included.
 */
export async function deleteMailFilesOfUser(userId: string): Promise<void> {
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
