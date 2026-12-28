'use client';

import { ThreadListPrimitive, useAui, useAuiState } from '@assistant-ui/react';
import { RECENTS_FILTERS, RECENTS_QUERY_KEY, useRecents } from '@gruenerator/shared/hooks';
import { useQueryClient } from '@tanstack/react-query';
import { Archive, ChevronDown } from 'lucide-react';
import { useState, useCallback, useEffect, useMemo, useRef } from 'react';

import { useExternalThread } from '../context/ExternalThreadContext';
import { buildRecentEntries } from '../lib/recentEntries';
import { cn } from '../lib/utils';
import { useRecentsFilterStore } from '../stores/recentsFilterStore';

import { RecentRow } from './thread/RecentRow';
import { RecentsFilterMenu } from './thread/RecentsFilterMenu';
import {
  GrueneratorThreadListItem,
  GrueneratorArchivedThreadListItem,
} from './thread/ThreadListItem';

const threadComponents = { ThreadListItem: GrueneratorThreadListItem };
const archivedComponents = { ThreadListItem: GrueneratorArchivedThreadListItem };

const THREADS_EXPANDED_KEY = 'sidebar-threads-expanded';

interface LoadMoreButtonProps {
  isLoading: boolean;
  /** Changes with every page that arrived. */
  loadedCount: number;
  onLoadMore: () => void;
}

/**
 * Asks for the next page whenever it scrolls into view (or is clicked). The
 * observer uses the viewport as root, which also works inside the host's own
 * scroll region.
 */
function LoadMoreButton({ isLoading, loadedCount, onLoadMore }: LoadMoreButtonProps) {
  const ref = useRef<HTMLButtonElement>(null);
  // `loadedCount` re-subscribes after each page: an observer only reports
  // changes, so a button that stays in view after growing would never fire again.
  useEffect(() => {
    const node = ref.current;
    if (isLoading || !node || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) onLoadMore();
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [isLoading, loadedCount, onLoadMore]);

  return (
    <button
      ref={ref}
      type="button"
      onClick={onLoadMore}
      disabled={isLoading}
      className="w-full rounded-md px-3 py-1.5 text-left text-xs text-foreground-muted transition-colors hover:text-foreground"
    >
      Mehr anzeigen
    </button>
  );
}

/**
 * „Zuletzt": the chats the runtime holds, mixed by date with every other format
 * from the server. The runtime holds only the pages loaded so far: it scans
 * its list on every composer state change, so loading everything made typing lag
 * for accounts with thousands of chats (#5987). For the same reason the other
 * formats stay out of the runtime.
 */
function RecentEntries() {
  const aui = useAui();
  const queryClient = useQueryClient();
  const filter = useRecentsFilterStore((s) => s.filter);
  const activePath = useExternalThread()?.activePath;

  const threadIds = useAuiState((s) => s.threads.threadIds);
  const threadItems = useAuiState((s) => s.threads.threadItems);
  const hasMoreThreads = useAuiState((s) => s.threads.hasMore);
  const isLoadingThreads = useAuiState((s) => s.threads.isLoading);
  const isLoadingMoreThreads = useAuiState((s) => s.threads.isLoadingMore);
  const recents = useRecents(filter);

  // What was just created or edited elsewhere shows up on the next page change.
  useEffect(() => {
    void queryClient.refetchQueries({ queryKey: RECENTS_QUERY_KEY, type: 'active', stale: true });
  }, [activePath, queryClient]);

  const { entries, loadNext } = useMemo(() => {
    const byId = new Map(threadItems.map((item) => [item.id, item]));
    return buildRecentEntries({
      filter,
      threads: threadIds.map((id) => byId.get(id) ?? { id }),
      hasMoreThreads,
      rows: recents.data?.items ?? [],
      // One failed page would otherwise be asked for again as long as the button is in view.
      hasMoreRows: recents.hasNextPage && !recents.isError,
    });
  }, [
    filter,
    threadIds,
    threadItems,
    hasMoreThreads,
    recents.data,
    recents.hasNextPage,
    recents.isError,
  ]);

  const { fetchNextPage } = recents;
  const loadMore = useCallback(() => {
    if (loadNext === 'chat') void aui.threads.loadMore();
    else if (loadNext === 'row') void fetchNextPage();
  }, [aui, loadNext, fetchNextPage]);

  const usesRows = filter !== 'chat';
  const usesThreads = filter === 'all' || filter === 'chat';
  const isLoading = (usesRows && recents.isPending) || (usesThreads && isLoadingThreads);
  const failed = usesRows && recents.isError;

  return (
    <>
      {entries.map((entry) =>
        entry.type === 'thread' ? (
          <ThreadListPrimitive.ItemByIndex
            key={entry.key}
            index={entry.index}
            components={threadComponents}
          />
        ) : (
          <RecentRow key={entry.key} item={entry.item} />
        )
      )}
      {failed && (
        <p className="px-3 py-1.5 text-xs text-foreground-muted">
          Nicht alles konnte geladen werden.{' '}
          <button type="button" onClick={() => void recents.refetch()} className="underline">
            Erneut versuchen
          </button>
        </p>
      )}
      {loadNext && (
        <LoadMoreButton
          isLoading={isLoading || isLoadingMoreThreads || recents.isFetchingNextPage}
          loadedCount={threadIds.length + (recents.data?.items.length ?? 0)}
          onLoadMore={loadMore}
        />
      )}
      {usesRows && recents.data?.notebooksMissing && (
        <p className="px-3 py-1.5 text-xs text-foreground-muted">
          Notebooks sind gerade nicht erreichbar.
        </p>
      )}
      {!isLoading &&
        !failed &&
        !loadNext &&
        entries.length === 0 &&
        !recents.data?.notebooksMissing && (
          <p className="px-3 py-1.5 text-sm text-foreground-muted">
            {RECENTS_FILTERS.find(({ id }) => id === filter)?.empty}
          </p>
        )}
    </>
  );
}

function ArchivedThreads() {
  const aui = useAui();
  const threadIds = useAuiState((s) => s.threads.archivedThreadIds);
  const hasMore = useAuiState((s) => s.threads.hasMore);
  const isLoadingMore = useAuiState((s) => s.threads.isLoadingMore);
  const loadMore = useCallback(() => void aui.threads.loadMore(), [aui]);

  return (
    <>
      {threadIds.map((threadId, index) => (
        <ThreadListPrimitive.ItemByIndex
          key={threadId}
          index={index}
          archived
          components={archivedComponents}
        />
      ))}
      {hasMore && (
        <LoadMoreButton
          isLoading={isLoadingMore}
          loadedCount={threadIds.length}
          onLoadMore={loadMore}
        />
      )}
    </>
  );
}

interface ChatThreadListProps {
  /**
   * When true, the list renders without its own scroll container so a parent
   * can manage scrolling for the entire sidebar (ChatGPT-style unified scroll).
   * Default false preserves the original behavior for callers that don't wrap
   * the list in their own scroll region.
   */
  noScroll?: boolean;
}

export function ChatThreadList({ noScroll = false }: ChatThreadListProps = {}) {
  const [showArchived, setShowArchived] = useState(false);
  const toggleArchived = useCallback(() => setShowArchived((prev) => !prev), []);

  const [isExpanded, setIsExpanded] = useState<boolean>(() => {
    try {
      const stored = localStorage.getItem(THREADS_EXPANDED_KEY);
      return stored === null ? true : stored === '1';
    } catch {
      return true;
    }
  });
  const toggleExpanded = useCallback(() => {
    setIsExpanded((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(THREADS_EXPANDED_KEY, next ? '1' : '0');
      } catch {
        // localStorage unavailable
      }
      return next;
    });
  }, []);

  const filter = useRecentsFilterStore((s) => s.filter);
  const setFilter = useRecentsFilterStore((s) => s.setFilter);
  const filterLabel = RECENTS_FILTERS.find(({ id }) => id === filter)?.label;

  const rootClass = noScroll ? 'flex flex-col' : 'flex flex-1 flex-col overflow-hidden';
  const innerClass = noScroll ? 'px-2' : 'flex-1 overflow-y-auto px-2 pt-2 scrollbar-thin';

  return (
    <ThreadListPrimitive.Root className={rootClass}>
      <div className={innerClass}>
        <div className="group/recents">
          <div className="flex min-h-7 items-center pr-[7px] max-md:min-h-11">
            <button
              type="button"
              onClick={toggleExpanded}
              aria-expanded={isExpanded}
              className="flex min-w-0 flex-1 items-center gap-1.5 self-stretch px-3 text-xs font-medium text-grey-600 transition-colors hover:text-foreground dark:text-grey-400"
            >
              <span className="truncate">
                Zuletzt{filter !== 'all' && isExpanded && ` · ${filterLabel}`}
              </span>
              <ChevronDown
                className={cn(
                  'h-3 w-3 shrink-0 transition-transform duration-150 motion-reduce:transition-none',
                  !isExpanded && '-rotate-90'
                )}
                aria-hidden="true"
              />
            </button>
            {isExpanded && <RecentsFilterMenu filter={filter} onChange={setFilter} />}
          </div>

          {isExpanded && <RecentEntries />}
        </div>

        {isExpanded && (filter === 'all' || filter === 'chat') && (
          <div className="mt-2">
            <button
              onClick={toggleArchived}
              className="flex w-full items-center gap-2 rounded-md px-3 py-1.5 text-xs font-medium text-foreground-muted transition-colors hover:text-foreground"
            >
              <Archive className="h-3.5 w-3.5" />
              Archiviert
              <ChevronDown
                className={cn(
                  'ml-auto h-3.5 w-3.5 transition-transform',
                  showArchived && 'rotate-180'
                )}
              />
            </button>

            {showArchived && <ArchivedThreads />}
          </div>
        )}
      </div>
    </ThreadListPrimitive.Root>
  );
}
