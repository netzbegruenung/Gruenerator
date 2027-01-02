/**
 * The Papierkorb registry: one thin handler per kind. The router, the purge
 * worker and `trashRegistry.vitest.ts` all iterate this same set.
 *
 * The real work (trash/restore/purge SQL, rights, side stores) lives in each
 * kind's own service next to its old delete code; a handler only adapts that
 * service to one shape.
 */
import { type TrashItem, type TrashKind } from '@gruenerator/contracts';

import { type StudioAssetRow } from '../../database/schema/studioAssets.js';
import {
  NotebookQdrantHelper,
  type TrashedNotebook,
} from '../../database/services/NotebookQdrantHelper.js';
import { getPostgresInstance } from '../../database/services/PostgresService.js';
import {
  getTrashedThread,
  listExpiredThreads,
  listTrashedThreads,
  purgeThread,
  restoreThread,
  trashThread,
  type TrashedThreadRow,
} from '../../routes/chat/services/threadTrashService.js';
import { CalendarError } from '../calendar/events/calendarError.js';
import { trashedEventRights } from '../calendar/events/eventAccess.js';
import {
  CALENDAR_EVENT_TRASH,
  noteRestored,
  removeEvent,
} from '../calendar/events/eventRepository.js';
import {
  getTrashedCollaborativeDocument,
  listExpiredCollaborativeDocuments,
  listTrashedCollaborativeDocuments,
  purgeCollaborativeDocument,
  restoreCollaborativeDocument,
  trashCollaborativeDocument,
  type QueryRunner,
  type TrashedCollabDocRow,
} from '../docs/CollaborativeDocumentService.js';
import {
  getTrashedDocument,
  listExpiredDocuments,
  listTrashedDocuments,
  purgeDocument,
  restoreDocument,
  trashDocuments,
  type TrashedDocumentRow,
} from '../document-services/PostgresDocumentService/metadataOperations.js';
import { deleteCommentsForEntity } from '../entityComments/entityCommentsCleanup.js';
import { deleteFavoritesForEntity } from '../entityFavorites/EntityFavoritesService.js';
import { deleteLikesForEntity } from '../entityLikes/EntityLikesService.js';
import { EXPLAINABLE_TRASH } from '../explainables/explainableRepository.js';
import { purgeExplainable, trashExplainable } from '../explainables/explainableTrash.js';
import {
  getTrashedGroup,
  listExpiredGroups,
  listTrashedGroups,
  purgeGroup,
  restoreGroup,
  trashGroup,
  type TrashedGroup,
} from '../groups/groupTrash.js';
import { MAIL_INBOX_TRASH, purgeMail } from '../mailInbox/mailTrash.js';
import { trashMessage } from '../mailInbox/messages.js';
import { MEETING_TRASH, purgeMeeting, trashMeeting } from '../meetings/meetingRepository.js';
import { PODCAST_TRASH, purgePodcast, trashPodcast } from '../podcasts/podcastRepository.js';
import { CUSTOM_PROMPT_TRASH, purgeCustomPrompt } from '../prompts/customPromptTrash.js';
import {
  deleteRecurringTask,
  purgeRecurringTask,
  RECURRING_TASK_TRASH,
} from '../recurringTasks/recurringTasksRepository.js';
import {
  purgeAbrechnung,
  REISEKOSTEN_ABRECHNUNG_TRASH,
  trashAbrechnung,
} from '../reisekosten/abrechnungService.js';
import { purgeSchedulePoll, SCHEDULE_POLL_TRASH } from '../schedulePolls/pollRepository.js';
import { getSharedMediaService, type TrashedShareRow } from '../sharedMediaService.js';
import {
  getTrashedSitePost,
  listExpiredSitePosts,
  listTrashedSitePosts,
  purgeSitePost,
  restoreSitePost,
  type SitePostRestoreResult,
  trashSitePostById,
} from '../sites/blog/postTrash.js';
import {
  getTrashedUserSite,
  listTrashedUserSites,
  purgeUserSite,
  restoreUserSite,
  trashUserSite,
  USER_SITE_TRASH,
} from '../sites/userSiteTrash.js';
import {
  STUDIO_ASSET_TRASH,
  purgeStudioAsset,
  trashStudioAssets,
} from '../studioAssets/studioAssetTrash.js';
import { getSubtitlerProjectService, type TrashedProjectRow } from '../subtitler/ProjectService.js';
import {
  purgeUserTemplate,
  trashUserTemplates,
  USER_TEMPLATE_TRASH,
} from '../templates/userTemplateTrash.js';
import { getKnowledgeService, KNOWLEDGE_TRASH } from '../user/KnowledgeService.js';
import {
  deleteLetterhead,
  LETTERHEAD_TRASH,
  purgeLetterhead,
} from '../user/letterheadRepository.js';
import { purgeSavedText, SAVED_TEXT_TRASH, trashSavedTexts } from '../user/savedTextTrash.js';
import { purgeTextForm, TEXT_FORM_TRASH } from '../user/textFormRepository.js';
import {
  deleteUserAgent,
  purgeUserAgent,
  USER_AGENT_TRASH,
} from '../userAgents/userAgentsRepository.js';
import {
  purgeVideoAiProject,
  trashVideoAiProject,
  VIDEO_AI_PROJECT_TRASH,
} from '../videoAi/projectRepository.js';

import {
  deleteTrashedRow,
  getTrashedOwnedRow,
  isRowId,
  listExpiredOwnedRows,
  listTrashedOwnedRows,
  purgeSideStore,
  restoreOwnedRow,
  trashOwnedRow,
  type OwnedRestoreResult,
  type OwnedTrashLookup,
  type OwnedTrashResult,
  type OwnedTrashTable,
  type Trashed,
} from './ownedRowTrash.js';
import { compareTrashKey, type TrashCursor } from './trashCursor.js';

export const TRASH_RETENTION_DAYS = 30;

const DAY_MS = 24 * 60 * 60 * 1000;

/** When the purge worker will remove an item trashed at `deletedAt`. */
export function purgeAtFor(deletedAt: Date): Date {
  return new Date(deletedAt.getTime() + TRASH_RETENTION_DAYS * DAY_MS);
}

export function toTrashItem(input: {
  kind: TrashKind;
  id: string;
  title: string;
  subtype: string | null;
  deletedAt: Date;
  deletedBeforeTrash?: boolean;
  format?: string | null;
}): TrashItem {
  return {
    kind: input.kind,
    id: input.id,
    title: input.title,
    subtype: input.subtype,
    deletedAt: input.deletedAt.toISOString(),
    deletedBeforeTrash: input.deletedBeforeTrash ?? false,
    ...(input.format ? { format: input.format } : {}),
    purgeAt: purgeAtFor(input.deletedAt).toISOString(),
  };
}

export type TrashLookup = TrashItem | 'not_found' | 'forbidden';

export interface TrashKindHandler {
  listTrashed(
    userId: string,
    opts: { limit: number; before: TrashCursor | null }
  ): Promise<TrashItem[]>;
  /**
   * One trashed item, if the user holds delete rights on it. Restore and
   * purge-now both go through this, so their rights are the delete rights.
   */
  getTrashed(userId: string, id: string): Promise<TrashLookup>;
  /** Only where fewer people may destroy an item than may restore it. */
  getPurgeable?(userId: string, id: string): Promise<TrashLookup>;
  trash(userId: string, id: string): Promise<'ok' | 'not_found' | 'forbidden'>;
  restore(userId: string, id: string): Promise<SitePostRestoreResult>;
  /**
   * Idempotent hard delete plus side stores. Only a row trashed before `cutoff`
   * (any trashed row when null) is removed; true when a row was deleted.
   */
  purge(id: string, cutoff: Date | null): Promise<boolean>;
  listExpired(cutoff: Date, limit: number): Promise<Array<{ id: string; userId: string | null }>>;
}

const runQuery: QueryRunner = <T>(sql: string, params?: unknown[]) =>
  getPostgresInstance().query<T>(sql, params);

const collabItem = (row: TrashedCollabDocRow): TrashItem =>
  toTrashItem({
    kind: 'collaborative_document',
    id: row.id,
    title: row.title,
    subtype: row.document_subtype,
    deletedAt: row.deleted_at,
    deletedBeforeTrash: row.deleted_before_trash,
    format: row.canvas_format,
  });

const collaborativeDocumentHandler: TrashKindHandler = {
  async listTrashed(userId, opts) {
    const rows = await listTrashedCollaborativeDocuments(runQuery, userId, opts);
    return rows.map(collabItem);
  },
  async getTrashed(userId, id) {
    const found = await getTrashedCollaborativeDocument(runQuery, id, userId);
    return found.status === 'ok' ? collabItem(found.row) : found.status;
  },
  async trash(userId, id) {
    const { status } = await trashCollaborativeDocument(id, userId, null);
    return status === 'linked_article' ? 'forbidden' : status;
  },
  async restore(userId, id) {
    return (await restoreCollaborativeDocument(runQuery, id, userId)).status;
  },
  purge(id, cutoff) {
    return purgeCollaborativeDocument(runQuery, id, cutoff);
  },
  listExpired(cutoff, limit) {
    return listExpiredCollaborativeDocuments(runQuery, cutoff, limit);
  },
};

const threadItem = (row: TrashedThreadRow): TrashItem =>
  toTrashItem({
    kind: 'chat_thread',
    id: row.id,
    title: row.title?.trim() || 'Unbenannter Chat',
    subtype: row.thread_type,
    deletedAt: row.deleted_at,
  });

const chatThreadHandler: TrashKindHandler = {
  async listTrashed(userId, opts) {
    return (await listTrashedThreads(userId, opts)).map(threadItem);
  },
  async getTrashed(userId, id) {
    const found = await getTrashedThread(id, userId);
    return found.status === 'ok' ? threadItem(found.row) : found.status;
  },
  async trash(userId, id) {
    const result = await trashThread(id, userId);
    return result === 'trashed' || result === 'deleted' ? 'ok' : result;
  },
  async restore(userId, id) {
    return (await restoreThread(id, userId)).status;
  },
  purge: purgeThread,
  listExpired: listExpiredThreads,
};

const notebookHelper = new NotebookQdrantHelper();

const notebookItem = (notebook: TrashedNotebook): TrashItem =>
  toTrashItem({
    kind: 'notebook',
    id: notebook.id,
    title: notebook.name,
    subtype: null,
    deletedAt: new Date(notebook.deleted_at),
  });

/**
 * Notebooks live only in Qdrant, which cannot sort by the trash key; the
 * user's trashed notebooks are few, so the page is cut in memory.
 */
const notebookHandler: TrashKindHandler = {
  async listTrashed(userId, opts) {
    const items = (await notebookHelper.listTrashedNotebookCollections(userId))
      .map(notebookItem)
      .sort(compareTrashKey);
    const before = opts.before;
    return (before ? items.filter((i) => compareTrashKey(i, before) > 0) : items).slice(
      0,
      opts.limit
    );
  },
  async getTrashed(userId, id) {
    const notebook = await notebookHelper.getTrashedNotebookCollection(id);
    if (!notebook) return 'not_found';
    return notebook.user_id === userId ? notebookItem(notebook) : 'forbidden';
  },
  async trash(userId, id) {
    const notebook = await notebookHelper.getNotebookCollection(id);
    if (!notebook) return 'not_found';
    if (notebook.user_id !== userId) return 'forbidden';
    return notebookHelper.trashNotebookCollection(id);
  },
  async restore(userId, id) {
    const found = await notebookHandler.getTrashed(userId, id);
    if (typeof found === 'string') return found;
    await notebookHelper.restoreNotebookCollection(id);
    return 'ok';
  },
  async purge(id, cutoff) {
    if (!(await notebookHelper.purgeNotebookCollection(id, cutoff))) return false;
    await purgeSideStore('notebook', id, 'entity_likes', () =>
      deleteLikesForEntity('notebook', id)
    );
    await purgeSideStore('notebook', id, 'entity_comments', () =>
      deleteCommentsForEntity('notebook', id)
    );
    await purgeSideStore('notebook', id, 'entity_favorites', () =>
      deleteFavoritesForEntity('notebook', id)
    );
    return true;
  },
  async listExpired(cutoff, limit) {
    const expired = await notebookHelper.listExpiredNotebookCollections(cutoff, limit);
    return expired.map((n) => ({ id: n.id, userId: n.user_id }));
  },
};

const documentItem = (row: TrashedDocumentRow): TrashItem =>
  toTrashItem({
    kind: 'document',
    id: row.id,
    title: row.title,
    subtype: row.source_type,
    deletedAt: row.deleted_at,
  });

const documentHandler: TrashKindHandler = {
  async listTrashed(userId, opts) {
    return (await listTrashedDocuments(getPostgresInstance(), userId, opts)).map(documentItem);
  },
  async getTrashed(userId, id) {
    const found = await getTrashedDocument(getPostgresInstance(), id, userId);
    return found.status === 'ok' ? documentItem(found.row) : found.status;
  },
  async trash(userId, id) {
    const trashed = await trashDocuments(getPostgresInstance(), [id], userId);
    return trashed.length > 0 ? 'ok' : 'not_found';
  },
  async restore(userId, id) {
    return (await restoreDocument(getPostgresInstance(), id, userId)).status;
  },
  purge: (id, cutoff) => purgeDocument(getPostgresInstance(), id, cutoff),
  listExpired: (cutoff, limit) => listExpiredDocuments(getPostgresInstance(), cutoff, limit),
};

const shareItem = (row: TrashedShareRow): TrashItem =>
  toTrashItem({
    kind: 'shared_media',
    id: row.share_token,
    title: row.title?.trim() || row.original_filename?.trim() || 'Ohne Titel',
    subtype: row.media_type,
    deletedAt: row.deleted_at,
  });

/** Keyed by `share_token`, the handle `DELETE /api/share/:shareToken` already uses. */
const sharedMediaHandler: TrashKindHandler = {
  async listTrashed(userId, opts) {
    return (await getSharedMediaService().listTrashedShares(userId, opts)).map(shareItem);
  },
  async getTrashed(userId, id) {
    const found = await getSharedMediaService().getTrashedShare(userId, id);
    return typeof found === 'string' ? found : shareItem(found);
  },
  async trash(userId, id) {
    const result = await getSharedMediaService().trashShare(userId, id);
    return result === 'studio_asset' ? 'forbidden' : result;
  },
  restore: (userId, id) => getSharedMediaService().restoreShare(userId, id),
  purge: (id, cutoff) => getSharedMediaService().purgeShare(id, cutoff),
  listExpired: (cutoff, limit) => getSharedMediaService().listExpiredShares(cutoff, limit),
};

const projectItem = (row: TrashedProjectRow): TrashItem =>
  toTrashItem({
    kind: 'subtitler_project',
    id: row.id,
    title: row.title.trim() || 'Unbenanntes Reel',
    subtype: null,
    deletedAt: row.deleted_at,
  });

const subtitlerProjectHandler: TrashKindHandler = {
  async listTrashed(userId, opts) {
    return (await getSubtitlerProjectService().listTrashedProjects(userId, opts)).map(projectItem);
  },
  async getTrashed(userId, id) {
    const found = await getSubtitlerProjectService().getTrashedProject(userId, id);
    return typeof found === 'string' ? found : projectItem(found);
  },
  trash: (userId, id) => getSubtitlerProjectService().trashProject(userId, id),
  restore: (userId, id) => getSubtitlerProjectService().restoreProject(userId, id),
  purge: (id, cutoff) => getSubtitlerProjectService().purgeProject(id, cutoff),
  listExpired: (cutoff, limit) => getSubtitlerProjectService().listExpiredProjects(cutoff, limit),
};

/** What an owner-bound kind adds to the shared steps in `ownedRowTrash.ts`. */
interface OwnedKindSpec<Row> {
  kind: TrashKind;
  table: OwnedTrashTable;
  title(row: Trashed<Row>): string;
  subtype?(row: Trashed<Row>): string | null;
  trash(userId: string, id: string): Promise<OwnedTrashResult>;
  /** Only where more people than the owner see a trashed row. */
  list?(
    userId: string,
    opts: { limit: number; before: TrashCursor | null }
  ): Promise<Array<Trashed<Row>>>;
  get?(userId: string, id: string): Promise<OwnedTrashLookup<Row>>;
  /** Only where a restore can clash with more than a unique index. */
  restore?(userId: string, id: string): Promise<OwnedRestoreResult>;
  purge(id: string, cutoff: Date | null): Promise<boolean>;
}

function ownedRowHandler<Row>(spec: OwnedKindSpec<Row>): TrashKindHandler {
  const item = (row: Trashed<Row>): TrashItem =>
    toTrashItem({
      kind: spec.kind,
      id: row.id,
      title: spec.title(row),
      subtype: spec.subtype?.(row) ?? null,
      deletedAt: new Date(row.deleted_at),
    });
  return {
    async listTrashed(userId, opts) {
      return (
        await (spec.list ?? ((u, o) => listTrashedOwnedRows<Row>(spec.table, u, o)))(userId, opts)
      ).map(item);
    },
    async getTrashed(userId, id) {
      const found = await (spec.get ?? ((u, i) => getTrashedOwnedRow<Row>(spec.table, u, i)))(
        userId,
        id
      );
      return typeof found === 'string' ? found : item(found);
    },
    trash: spec.trash,
    restore: spec.restore ?? ((userId, id) => restoreOwnedRow(spec.table, userId, id)),
    purge: spec.purge,
    listExpired: (cutoff, limit) => listExpiredOwnedRows(spec.table, cutoff, limit),
  };
}

type Titled = { title: string | null };

const titled = (value: string | null, fallback: string): string => value?.trim() || fallback;

const okOr404 = (done: boolean): OwnedTrashResult => (done ? 'ok' : 'not_found');

const userAgentHandler = ownedRowHandler<Titled>({
  kind: 'user_agent',
  table: USER_AGENT_TRASH,
  title: (row) => titled(row.title, 'Unbenannter Agent'),
  trash: async (userId, id) => okOr404(await deleteUserAgent(userId, id)),
  purge: purgeUserAgent,
});

const userTemplateHandler = ownedRowHandler<Titled>({
  kind: 'user_template',
  table: USER_TEMPLATE_TRASH,
  title: (row) => titled(row.title, 'Unbenannte Vorlage'),
  trash: async (userId, id) => okOr404((await trashUserTemplates(userId, [id])).length > 0),
  purge: purgeUserTemplate,
});

const userTextFormHandler = ownedRowHandler<Titled>({
  kind: 'user_text_form',
  table: TEXT_FORM_TRASH,
  title: (row) => titled(row.title, 'Unbenanntes Rezept'),
  trash: (userId, id) => trashOwnedRow(TEXT_FORM_TRASH, userId, id),
  purge: purgeTextForm,
});

const customPromptHandler = ownedRowHandler<Titled>({
  kind: 'custom_prompt',
  table: CUSTOM_PROMPT_TRASH,
  title: (row) => titled(row.title, 'Unbenannter Prompt'),
  trash: (userId, id) => trashOwnedRow(CUSTOM_PROMPT_TRASH, userId, id),
  purge: purgeCustomPrompt,
});

const userSiteHandler = ownedRowHandler<Titled>({
  kind: 'user_site',
  table: USER_SITE_TRASH,
  title: (row) => titled(row.title, 'Unbenannte Website'),
  list: listTrashedUserSites,
  get: getTrashedUserSite,
  trash: trashUserSite,
  restore: restoreUserSite,
  purge: purgeUserSite,
});

const sitePostItem = (row: { id: string; title: string; deleted_at: Date }): TrashItem =>
  toTrashItem({
    kind: 'site_post',
    id: row.id,
    title: titled(row.title, 'Unbenannter Artikel'),
    subtype: null,
    deletedAt: new Date(row.deleted_at),
  });

const sitePostHandler: TrashKindHandler = {
  listTrashed: async (userId, opts) => (await listTrashedSitePosts(userId, opts)).map(sitePostItem),
  getTrashed: async (userId, id) => {
    const found = await getTrashedSitePost(userId, id);
    return typeof found === 'string' ? found : sitePostItem(found);
  },
  trash: trashSitePostById,
  restore: restoreSitePost,
  purge: purgeSitePost,
  listExpired: listExpiredSitePosts,
};

const recurringTaskHandler = ownedRowHandler<Titled>({
  kind: 'recurring_task',
  table: RECURRING_TASK_TRASH,
  title: (row) => titled(row.title, 'Unbenannte Wiederkehrende Aufgabe'),
  trash: async (userId, id) => okOr404(await deleteRecurringTask(userId, id)),
  purge: purgeRecurringTask,
});

const userLetterheadHandler = ownedRowHandler<Titled>({
  kind: 'user_letterhead',
  table: LETTERHEAD_TRASH,
  title: (row) => titled(row.title, 'Unbenannter Briefkopf'),
  trash: async (userId, id) => okOr404(isRowId(id) && (await deleteLetterhead(userId, id))),
  purge: purgeLetterhead,
});

const userDocumentHandler = ownedRowHandler<Titled>({
  kind: 'user_document',
  table: SAVED_TEXT_TRASH,
  title: (row) => titled(row.title, 'Unbenannter Text'),
  trash: async (userId, id) => okOr404((await trashSavedTexts(userId, [id])).length > 0),
  purge: purgeSavedText,
});

const userKnowledgeHandler = ownedRowHandler<Titled>({
  kind: 'user_knowledge',
  table: KNOWLEDGE_TRASH,
  title: (row) => titled(row.title, 'Unbenannter Eintrag'),
  trash: (userId, id) => trashOwnedRow(KNOWLEDGE_TRASH, userId, id),
  purge: (id, cutoff) => getKnowledgeService().purgeUserKnowledge(id, cutoff),
});

const reisekostenAbrechnungHandler = ownedRowHandler<Titled>({
  kind: 'reisekosten_abrechnung',
  table: REISEKOSTEN_ABRECHNUNG_TRASH,
  title: (row) => titled(row.title, 'Unbenannte Reisekostenabrechnung'),
  trash: async (userId, id) => okOr404(await trashAbrechnung(userId, id)),
  purge: purgeAbrechnung,
});

const explainableHandler = ownedRowHandler<Titled>({
  kind: 'explainable',
  table: EXPLAINABLE_TRASH,
  title: (row) => titled(row.title, 'Unbenanntes Explainable'),
  trash: async (userId, id) => okOr404(await trashExplainable(userId, id)),
  purge: purgeExplainable,
});

const podcastHandler = ownedRowHandler<Titled>({
  kind: 'podcast',
  table: PODCAST_TRASH,
  title: (row) => titled(row.title, 'Unbenannter Podcast'),
  trash: trashPodcast,
  purge: purgePodcast,
});

const meetingHandler = ownedRowHandler<Titled>({
  kind: 'meeting',
  table: MEETING_TRASH,
  title: (row) => titled(row.title, 'Unbenanntes Meeting'),
  trash: async (userId, id) => okOr404(await trashMeeting(id, userId)),
  purge: purgeMeeting,
});

const schedulePollHandler = ownedRowHandler<Titled>({
  kind: 'schedule_poll',
  table: SCHEDULE_POLL_TRASH,
  title: (row) => titled(row.title, 'Unbenannte Terminumfrage'),
  trash: (userId, id) => trashOwnedRow(SCHEDULE_POLL_TRASH, userId, id),
  purge: purgeSchedulePoll,
});

/** Listed and destroyed by their author; a project admin may undo what they removed. */
const calendarEventRows = ownedRowHandler<Titled>({
  kind: 'calendar_event',
  table: CALENDAR_EVENT_TRASH,
  title: (row) => titled(row.title, 'Unbenannter Termin'),
  get: async (userId, id) => {
    const rights = await trashedEventRights(userId, id);
    if (!rights) return 'not_found';
    return rights.mayDelete
      ? getTrashedOwnedRow<Titled>(CALENDAR_EVENT_TRASH, rights.authorId, id)
      : 'forbidden';
  },
  restore: async (userId, id) => {
    const rights = await trashedEventRights(userId, id);
    if (!rights) return 'not_found';
    if (!rights.mayDelete) return 'forbidden';
    const result = await restoreOwnedRow(CALENDAR_EVENT_TRASH, rights.authorId, id);
    if (result === 'ok') await noteRestored(userId, id);
    return result;
  },
  trash: async (userId, id) => {
    try {
      await removeEvent(userId, id);
      return 'ok';
    } catch (error) {
      if (error instanceof CalendarError) return error.status === 403 ? 'forbidden' : 'not_found';
      throw error;
    }
  },
  purge: async (id, cutoff) => (await deleteTrashedRow(CALENDAR_EVENT_TRASH, id, cutoff)) !== null,
});

const calendarEventHandler: TrashKindHandler = {
  ...calendarEventRows,
  async getPurgeable(userId, id) {
    const own = await getTrashedOwnedRow<Titled>(CALENDAR_EVENT_TRASH, userId, id);
    // Somebody else's answers like an unknown one.
    if (typeof own === 'string') return 'not_found';
    return toTrashItem({
      kind: 'calendar_event',
      id: own.id,
      title: titled(own.title, 'Unbenannter Termin'),
      subtype: null,
      deletedAt: new Date(own.deleted_at),
    });
  },
};

const videoAiProjectHandler = ownedRowHandler<Titled>({
  kind: 'video_ai_project',
  table: VIDEO_AI_PROJECT_TRASH,
  title: (row) => titled(row.title, 'Unbenannter KI-Schnitt'),
  trash: trashVideoAiProject,
  purge: purgeVideoAiProject,
});

const studioAssetHandler = ownedRowHandler<Titled & Pick<StudioAssetRow, 'kind'>>({
  kind: 'studio_asset',
  table: STUDIO_ASSET_TRASH,
  title: (row) =>
    titled(
      row.title,
      row.kind === 'background' ? 'Unbenannter Hintergrund' : 'Unbenannter Sticker'
    ),
  subtype: (row) => row.kind,
  trash: async (userId, id) => okOr404((await trashStudioAssets(userId, [id])).length > 0),
  purge: purgeStudioAsset,
});

const groupItem = (row: TrashedGroup): TrashItem =>
  toTrashItem({
    kind: 'group',
    id: row.id,
    title: titled(row.name, 'Unbenanntes Projekt'),
    subtype: row.group_type,
    deletedAt: new Date(row.deleted_at),
  });

/** Rights are creator or admin member, not `user_id` — hence not an owned-row kind. */
const groupHandler: TrashKindHandler = {
  async listTrashed(userId, opts) {
    return (await listTrashedGroups(userId, opts)).map(groupItem);
  },
  async getTrashed(userId, id) {
    const found = await getTrashedGroup(userId, id);
    return typeof found === 'string' ? found : groupItem(found);
  },
  async trash(userId, id) {
    const result = await trashGroup(userId, id);
    return result === 'system' ? 'forbidden' : result;
  },
  restore: restoreGroup,
  purge: purgeGroup,
  listExpired: listExpiredGroups,
};

const mailInboxMessageHandler = ownedRowHandler<{ subject: string | null }>({
  kind: 'mail_inbox_message',
  table: MAIL_INBOX_TRASH,
  title: (row) => titled(row.subject, 'Mail ohne Betreff'),
  // Only accepted mails can be trashed. The unique key (user_id, message_key)
  // covers trashed rows too, so a restore cannot collide.
  trash: async (userId, id) => okOr404(await trashMessage(userId, id)),
  purge: purgeMail,
});

export const TRASH_KINDS = {
  collaborative_document: collaborativeDocumentHandler,
  chat_thread: chatThreadHandler,
  notebook: notebookHandler,
  document: documentHandler,
  shared_media: sharedMediaHandler,
  subtitler_project: subtitlerProjectHandler,
  user_agent: userAgentHandler,
  user_template: userTemplateHandler,
  user_text_form: userTextFormHandler,
  custom_prompt: customPromptHandler,
  user_site: userSiteHandler,
  recurring_task: recurringTaskHandler,
  user_letterhead: userLetterheadHandler,
  user_document: userDocumentHandler,
  user_knowledge: userKnowledgeHandler,
  group: groupHandler,
  reisekosten_abrechnung: reisekostenAbrechnungHandler,
  explainable: explainableHandler,
  podcast: podcastHandler,
  studio_asset: studioAssetHandler,
  video_ai_project: videoAiProjectHandler,
  site_post: sitePostHandler,
  meeting: meetingHandler,
  schedule_poll: schedulePollHandler,
  calendar_event: calendarEventHandler,
  mail_inbox_message: mailInboxMessageHandler,
} satisfies Record<TrashKind, TrashKindHandler>;

export function trashHandlerFor(kind: TrashKind): TrashKindHandler {
  return TRASH_KINDS[kind];
}
