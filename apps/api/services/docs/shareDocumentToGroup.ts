import { getPostgresInstance } from '../../database/services/PostgresService.js';
import { createLogger } from '../../utils/logger.js';
import { addGroupShare } from '../groups/groupShareWriter.js';

const log = createLogger('ShareDocumentToGroup');

/**
 * Owner-only. Used by the chat confirm flow (`share_doc`) and the MCP
 * documents tool; throws user-facing German errors.
 */
export async function shareDocumentToGroup(opts: {
  userId: string;
  docId: string;
  docTitle: string;
  groupId: string;
  groupName: string;
  permissionLevel: string;
}): Promise<{ message: string; url: string }> {
  const { userId, docId, docTitle, groupId, groupName, permissionLevel } = opts;
  const pg = getPostgresInstance();

  const doc = (await pg.query(
    'SELECT created_by, document_subtype FROM collaborative_documents WHERE id = $1 AND is_deleted = false',
    [docId]
  )) as { created_by: string; document_subtype: string | null }[];

  // Boards share through the same card (`share_doc`); only wording and link differ.
  const isBoard = doc[0]?.document_subtype === 'boards';
  const noun = isBoard ? 'Board' : 'Dokument';
  if (!doc.length || doc[0].created_by !== userId) {
    throw new Error(`Nur die erstellende Person kann ${isBoard ? 'Boards' : 'Dokumente'} teilen.`);
  }

  // Throws the gate's sentence when the user may not share there; own
  // notification below.
  const { created } = await addGroupShare({
    userId,
    groupId,
    contentType: 'collaborative_documents',
    contentId: docId,
    permissions: { read: true, write: permissionLevel === 'editor' },
    notify: false,
  });
  if (!created) {
    throw new Error(
      `${isBoard ? 'Das Board' : 'Das Dokument'} ist bereits mit „${groupName}" geteilt.`
    );
  }

  import('../notifications/index.js')
    .then(({ notifyGroupMembers }) =>
      notifyGroupMembers({
        groupId,
        excludeUserId: userId,
        type: 'group_content_shared',
        title: `${noun} geteilt`,
        body: `${isBoard ? 'Ein Board' : 'Ein Dokument'} „${docTitle}" wurde mit dem Projekt geteilt`,
        actionUrl: isBoard ? `/boards/${docId}` : `/office/${docId}`,
        metadata: { documentId: docId, groupId },
      })
    )
    .catch((err) => log.warn('Failed to notify group members:', err));

  return {
    message: `${noun} **„${docTitle}"** wurde mit **${groupName}** geteilt (${permissionLevel === 'editor' ? 'Bearbeiten' : 'Nur lesen'}).`,
    url: isBoard ? `/boards/${docId}` : `/document/${docId}`,
  };
}
