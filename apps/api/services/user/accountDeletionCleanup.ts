/**
 * What account deletion removes before the profile row goes. No FK cascade
 * reaches any of it: `collaborative_documents.created_by` is SET NULL,
 * notebooks live in Qdrant, `entity_likes` and `entity_comments` have no FK to
 * the item at all, `user_agents` and `user_text_forms` have no FK to the
 * profile (#4723), the memory and chat-recall vectors live in Qdrant (their
 * Postgres rows cascade, the points do not), the Yjs draft of a Website is keyed by the bare site id, and the OAuth
 * tokens of connected accounts (Microsoft, Google, …) live in Nango. Account
 * deletion stays hard — nothing here goes through the Papierkorb.
 *
 * Every step is best-effort: a failure is reported and the rest goes on, so
 * one broken item cannot block deleting the account.
 */
import { env } from '../../config/env.js';
import { NotebookQdrantHelper } from '../../database/services/NotebookQdrantHelper.js';
import { getPostgresInstance } from '../../database/services/PostgresService.js';
import { createLogger } from '../../utils/logger.js';
import { reportBackgroundError } from '../../utils/reportBackgroundError.js';
import { deleteThreadRecallPointsForUser } from '../chat/threadRecallEmbeddingService.js';
import { closeCollabRooms } from '../collab/hocuspocusInternal.js';
import { ConnectionService } from '../connections/ConnectionService.js';
import { purgeSoleOwnedCollaborativeDocuments } from '../docs/CollaborativeDocumentService.js';
import { removeCollabIndex } from '../docs/collabSearchIndex.js';
import { removeUserOriginals } from '../document-services/documentOriginals.js';
import {
  deleteCommentsForEntity,
  deleteCommentsOnItemsOfDeletedUser,
} from '../entityComments/entityCommentsCleanup.js';
import {
  deleteFavoritesForEntity,
  deleteFavoritesOfDeletedUser,
} from '../entityFavorites/EntityFavoritesService.js';
import {
  deleteLikesForEntity,
  deleteLikesOfDeletedUser,
} from '../entityLikes/EntityLikesService.js';
import { deleteMailFilesOfUser } from '../mailInbox/mailTrash.js';
import { deleteAudioOfUser } from '../meetings/meetingAudio.js';
import { qdrantMemoryVectors } from '../memory/memoryStore.js';
import { purgeSchedulePoll, SCHEDULE_POLL_TRASH } from '../schedulePolls/pollRepository.js';
import {
  handOverArticleDocuments,
  purgeSiteChatThreads,
  reassignSitesBeforeAccountDeletion,
} from '../sites/userSiteTrash.js';
import { forgetStartSuggestions } from '../startSuggestions/cache.js';
import { type OwnedTrashTable, trashAllOwnedRowsOfDeletedUser } from '../trash/ownedRowTrash.js';
import { purgeUserAgent, USER_AGENT_TRASH } from '../userAgents/userAgentsRepository.js';

import { removeProfileAvatarImage } from './profileAvatarImage.js';
import { purgeTextForm, TEXT_FORM_TRASH } from './textFormRepository.js';

const log = createLogger('accountDeletion');

/**
 * Every row of the person, trashed ones included, through the kind's purge —
 * so likes, comments and item reactions go with it. Returns how many went.
 */
async function purgeAllOwnedRows(
  t: OwnedTrashTable,
  userId: string,
  purge: (id: string, cutoff: Date | null) => Promise<boolean>
): Promise<number> {
  let purged = 0;
  try {
    for (const id of await trashAllOwnedRowsOfDeletedUser(t, userId)) {
      try {
        if (await purge(id, null)) purged++;
      } catch (error) {
        reportBackgroundError(error, { job: 'account-deletion', kind: t.table, id });
      }
    }
  } catch (error) {
    reportBackgroundError(error, { job: 'account-deletion', store: t.table });
  }
  return purged;
}

export async function cleanUpBeforeProfileDelete(userId: string): Promise<void> {
  const postgres = getPostgresInstance();

  // First, and not best-effort: the profile DELETE cascades `user_sites.user_id`, and the purge
  // below would take the documents behind a team's articles. A failed handover stops the
  // deletion before anything is removed.
  const { purged, handedOver } = await postgres.transaction(async (tx) => ({
    purged: await reassignSitesBeforeAccountDeletion(userId, tx),
    handedOver: await handOverArticleDocuments(userId, tx),
  }));
  await closeCollabRooms(purged.rooms);
  try {
    await purgeSiteChatThreads(purged.siteIds);
  } catch (error) {
    reportBackgroundError(error, { job: 'account-deletion', store: 'site_chat_threads' });
  }
  const sites = purged.siteIds.length;
  // Open editors keep the rights they connected with: the leaver's on every handed document,
  // and those of link guests where no owner is left.
  const handedIds = handedOver.map((doc) => doc.id);
  const ownerless = handedOver.filter((doc) => !doc.heir).map((doc) => doc.id);
  await closeCollabRooms(handedIds, userId);
  await closeCollabRooms(ownerless);
  // A failure leaves the marked index row, so the index worker retries.
  for (const id of handedIds) {
    try {
      await removeCollabIndex(id);
    } catch (error) {
      reportBackgroundError(error, { job: 'account-deletion', store: 'collab_search_points', id });
    }
  }

  const docs = await purgeSoleOwnedCollaborativeDocuments(
    (sql, params) => postgres.query(sql, params),
    userId
  );

  let notebooks = 0;
  try {
    const helper = new NotebookQdrantHelper();
    for (const id of await helper.listAllNotebookIdsOfUser(userId)) {
      try {
        await helper.deleteNotebookCollection(id);
        await deleteLikesForEntity('notebook', id);
        // Notebooks are not in Postgres, so the item sweeps below cannot see them.
        await deleteCommentsForEntity('notebook', id);
        await deleteFavoritesForEntity('notebook', id);
        notebooks++;
      } catch (error) {
        reportBackgroundError(error, { job: 'account-deletion', kind: 'notebook', id });
      }
    }
  } catch (error) {
    reportBackgroundError(error, { job: 'account-deletion', store: 'notebook_collections' });
  }

  // The `documents` FK cascade removes the rows, never their kept files.
  try {
    await removeUserOriginals(userId);
  } catch (error) {
    reportBackgroundError(error, { job: 'account-deletion', store: 'document_originals' });
  }

  // The `meetings` rows cascade, their audio does not.
  try {
    await deleteAudioOfUser(userId);
  } catch (error) {
    reportBackgroundError(error, { job: 'account-deletion', store: 'meeting_audio' });
  }

  // The `mail_inbox_*` rows cascade, the raw mails and attachments do not.
  try {
    await deleteMailFilesOfUser(userId);
  } catch (error) {
    reportBackgroundError(error, { job: 'account-deletion', store: 'mail_inbox_files' });
  }

  // The profile row goes, the uploaded picture file would stay.
  try {
    await removeProfileAvatarImage(userId);
  } catch (error) {
    reportBackgroundError(error, { job: 'account-deletion', store: 'profile_avatars' });
  }

  // Redis has no cascade: the start suggestions quote the person's chats.
  try {
    await forgetStartSuggestions(userId);
  } catch (error) {
    reportBackgroundError(error, { job: 'account-deletion', store: 'start_suggestions' });
  }

  // The `user_memories` and `chat_threads` rows cascade; their Qdrant points do not.
  try {
    await qdrantMemoryVectors.removeAll(userId);
  } catch (error) {
    reportBackgroundError(error, { job: 'account-deletion', store: 'user_memories' });
  }

  try {
    await deleteThreadRecallPointsForUser(userId);
  } catch (error) {
    reportBackgroundError(error, { job: 'account-deletion', store: 'chat_thread_recall' });
  }

  const agents = await purgeAllOwnedRows(USER_AGENT_TRASH, userId, purgeUserAgent);
  const recipes = await purgeAllOwnedRows(TEXT_FORM_TRASH, userId, purgeTextForm);
  // The rows would cascade, their shares into projects would not.
  const polls = await purgeAllOwnedRows(SCHEDULE_POLL_TRASH, userId, purgeSchedulePoll);

  try {
    await deleteLikesOfDeletedUser(userId);
  } catch (error) {
    reportBackgroundError(error, { job: 'account-deletion', store: 'entity_likes' });
  }

  try {
    await deleteCommentsOnItemsOfDeletedUser(userId);
  } catch (error) {
    reportBackgroundError(error, { job: 'account-deletion', store: 'entity_comments' });
  }

  try {
    await deleteFavoritesOfDeletedUser(userId);
  } catch (error) {
    reportBackgroundError(error, { job: 'account-deletion', store: 'entity_favorites' });
  }

  let connections = 0;
  if (env.NANGO_SECRET_KEY) {
    try {
      connections = await ConnectionService.deleteAllConnections(userId);
    } catch (error) {
      reportBackgroundError(error, { job: 'account-deletion', store: 'nango' });
    }
  }

  log.info(
    `Removed ${docs} sole-owned documents, ${notebooks} notebooks, ${agents} agents, ${recipes} recipes, ${polls} polls, ${sites} websites (sole-admin, no one left), handed over ${handedOver.length} article documents and ${connections} connections of ${userId}`
  );
}
