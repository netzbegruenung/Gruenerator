import { requestThreadListReload } from '@gruenerator/chat';
import { type TrashKind } from '@gruenerator/contracts';
import { GROUPS_QUERY_KEY, PUBLIC_GROUPS_QUERY_KEY } from '@gruenerator/shared/groups';
import { MENTION_RECIPES_KEY } from '@gruenerator/shared/grueneratoren';
import { MEDIA_LIBRARY_QUERY_KEY } from '@gruenerator/shared/media-library';
import { type QueryClient, type QueryKey } from '@tanstack/react-query';

import { BOARDS_QUERY_KEY } from '../../hooks/useBoardsTyped';
import { calendarKeys } from '../meetings/kalender/loadCalendar';
import { LETTERHEADS_QUERY_KEY } from '../settings/letterheadApi';

const ALWAYS: readonly QueryKey[] = [['recent-activity'], ['content'], ['trash']];

/**
 * The caches that list a kind's live items, invalidated after a restore puts one
 * back. Prefix keys: `['notebookCollections']` covers own, shared and public.
 *
 * Empty on purpose: `chat_thread` — the thread list lives in the chat runtime,
 * not in TanStack, and is reloaded below via `requestThreadListReload()`.
 *
 * The chat `@`-mention pickers (packages/chat `useMentionablesQuery`) cache the
 * same lists under their own `mention-*` keys, so they are listed next to the page caches.
 * `mention-user-notebooks` is the exception in what it fetches: it reads through the
 * `notebookCollections` entry (one request) and only re-derives the @mention registry.
 */
const BY_KIND: Record<TrashKind, readonly QueryKey[]> = {
  collaborative_document: [
    ['documents', 'list'],
    BOARDS_QUERY_KEY,
    ['canvas', 'list'],
    ['mention-docs'],
    ['mention-boards'],
    ['mention-sheets'],
  ],
  chat_thread: [],
  notebook: [['notebookCollections'], ['notebook', 'collection'], ['mention-user-notebooks']],
  document: [['notebook', 'collection']],
  shared_media: [MEDIA_LIBRARY_QUERY_KEY],
  subtitler_project: [],
  user_agent: [['user-agents'], ['mention-user-agents']],
  user_template: [['userTemplates'], ['profileData'], ['user-templates', 'docs-and-boards']],
  user_text_form: [['text-forms'], MENTION_RECIPES_KEY],
  custom_prompt: [['mention-custom-agents']],
  user_site: [['sites']],
  // The blog's queries sit under the same key.
  site_post: [['sites']],
  recurring_task: [['recurring-tasks']],
  user_letterhead: [LETTERHEADS_QUERY_KEY],
  user_document: [['userTexts']],
  user_knowledge: [['anweisungenWissen']],
  group: [GROUPS_QUERY_KEY, PUBLIC_GROUPS_QUERY_KEY],
  reisekosten_abrechnung: [['reisekosten', 'abrechnungen']],
  explainable: [['explainables']],
  podcast: [['podcasts']],
  studio_asset: [['studio-assets']],
  video_ai_project: [['video-ai-projects']],
  meeting: [['meetings']],
  schedule_poll: [['schedule-polls']],
  calendar_event: [calendarKeys.mine, calendarKeys.projects],
  mail_inbox_message: [['mail-inbox']],
};

/** `kind: null` — a change across kinds (emptying the trash) touches only the shared lists. */
export function invalidateAfterTrashChange(qc: QueryClient, kind: TrashKind | null): void {
  const keys = kind ? [...ALWAYS, ...BY_KIND[kind]] : ALWAYS;
  for (const queryKey of keys) void qc.invalidateQueries({ queryKey });
  if (kind === 'chat_thread') requestThreadListReload();
}
