import { type RecentItem } from '@gruenerator/contracts';
import { type RecentsFilter } from '@gruenerator/shared/hooks';
import { mergeRecents } from '@gruenerator/shared/utils';

/** A chat as the runtime lists it. */
export interface RecentThread {
  id: string;
  remoteId?: string | undefined;
  externalId?: string | undefined;
  custom?: Record<string, unknown> | undefined;
}

/** One line of „Zuletzt": a chat, by its position in the runtime's list, or a server row. */
export type RecentEntry =
  { type: 'thread'; key: string; index: number } | { type: 'row'; key: string; item: RecentItem };

interface RecentEntriesInput {
  filter: RecentsFilter;
  /** The runtime's regular threads, in its order. */
  threads: readonly RecentThread[];
  hasMoreThreads: boolean;
  rows: readonly RecentItem[];
  hasMoreRows: boolean;
}

/** Notebook chats kept in the browser ride in the runtime under this prefix. */
const EXTERNAL_NOTEBOOK = 'notebook:';

/** No date yet: a chat that was just started, which belongs at the top. */
function dateOfThread({ thread }: { thread: RecentThread }): number {
  const updatedAt = thread.custom?.updatedAt;
  return typeof updatedAt === 'number' ? updatedAt : Number.POSITIVE_INFINITY;
}

export function buildRecentEntries({
  filter,
  threads,
  hasMoreThreads,
  rows,
  hasMoreRows,
}: RecentEntriesInput): { entries: RecentEntry[]; loadNext: 'chat' | 'row' | null } {
  const indexed = threads.map((thread, index) => ({ thread, index }));
  const notebookRows = new Set(
    rows.flatMap((row) => (row.kind === 'notebook' ? [EXTERNAL_NOTEBOOK + row.id] : []))
  );
  // A notebook with a row of its own is not listed a second time for its chat.
  const notebookChats = indexed.filter(
    ({ thread }) => thread.externalId && !notebookRows.has(thread.remoteId ?? '')
  );
  const chats = indexed.filter(({ thread }) => !thread.externalId);

  const shownThreads =
    filter === 'all'
      ? indexed.filter((entry) => !entry.thread.externalId || notebookChats.includes(entry))
      : filter === 'chat'
        ? chats
        : filter === 'notebook'
          ? notebookChats
          : [];

  // Notebook chats all ride on the first page. One older than the loaded chats
  // waits for the pages in between, or those would land below it.
  const moreThreads = hasMoreThreads && (filter === 'all' || filter === 'chat');
  const reached = moreThreads ? Math.min(...chats.map(dateOfThread)) : Number.NEGATIVE_INFINITY;

  const merged = mergeRecents(
    {
      items: shownThreads
        .filter((entry) => dateOfThread(entry) >= reached)
        .sort((a, b) => {
          const [dateA, dateB] = [dateOfThread(a), dateOfThread(b)];
          // Two chats without a date: their difference is not a number.
          return dateA === dateB ? 0 : dateB - dateA;
        }),
      dateOf: dateOfThread,
      hasMore: moreThreads,
    },
    {
      items: filter === 'chat' ? [] : rows,
      dateOf: (row) => Date.parse(row.date),
      hasMore: hasMoreRows && filter !== 'chat',
    }
  );

  // The „Sharepics" rows name chats too: one the runtime holds draws as the chat it is.
  const loaded = new Map(chats.map(({ thread, index }) => [thread.remoteId, { thread, index }]));
  return {
    entries: merged.items.map((entry): RecentEntry => {
      const chat =
        entry.source === 'chat'
          ? entry.item
          : entry.item.kind === 'chat'
            ? loaded.get(entry.item.id)
            : undefined;
      if (chat) return { type: 'thread', key: chat.thread.id, index: chat.index };
      const item = entry.item as RecentItem;
      return { type: 'row', key: `${item.kind}:${item.id}`, item };
    }),
    loadNext: merged.loadNext,
  };
}
