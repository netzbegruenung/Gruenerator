import { EditorChatPanel } from '@gruenerator/chat';
import { CollabUnavailable, getAuthErrorMessage, useSyncGate } from '@gruenerator/collab';
import { DocsProvider } from '@gruenerator/docs';
import { getContractsClient } from '@gruenerator/shared/api';
import { PillButton } from '@gruenerator/shared/components/EditorChrome';
import { slugifyName } from '@gruenerator/shared/utils';
import { ConfirmDialogProvider, useScreenCornerReservation, Skeleton } from '@gruenerator/ui';
import { useQueryClient } from '@tanstack/react-query';
import {
  lazy,
  type ReactNode,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { FiMessageSquare } from 'react-icons/fi';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';

import { DottedBackground } from '../../components/common/DottedBackground';
import withAuthRequired from '../../components/common/LoginRequired/withAuthRequired';
import ErrorBoundary from '../../components/ErrorBoundary';
import { useDocumentTitle } from '../../components/hooks/useDocumentTitle';
import { useBoardsTyped } from '../../hooks/useBoardsTyped';
import { useHostAwareBack } from '../../hooks/useHostAwareBack';
import { useAuthStore } from '../../stores/authStore';
import { downloadBlob, downloadFile } from '../../utils/downloadFile';
import { webAppDocsAdapter } from '../docs/docsAdapter';
import { useTrashUndoToast } from '../trash/trashUndoToast';

import { BoardActivitySheet } from './components/board-overview/BoardActivitySheet';
import {
  BoardActiveFilters,
  BoardFilterControl,
  BoardSearchControl,
} from './components/board-overview/BoardQuickBar';
import { BoardFieldsDialog } from './components/board-overview/settings/BoardFieldsDialog';
import { BoardCalendarView } from './components/BoardCalendarView';
import { BoardGanttView } from './components/BoardGanttView';
import { BoardInlineHeader } from './components/BoardInlineHeader';
import { BoardListView } from './components/BoardListView';
import { BoardTableView } from './components/BoardTableView';
import { CardContextMenu, type ColumnOrder } from './components/CardContextMenu';
import { CardDetailPanel } from './components/CardDetailPanel';
import { PlannerKanban } from './components/PlannerKanban';
import { ViewSwitcher } from './components/ViewSwitcher';
import { ViewToolbar } from './components/ViewToolbar';
import { WhiteboardView } from './components/WhiteboardView';
import { BoardEmbedContext } from './context/BoardEmbedContext';
import { BoardReadOnlyContext } from './context/BoardReadOnlyContext';
import { TaskDoneProvider, type TaskDoneValue } from './context/TaskDoneContext';
import { useBoardActivityFeed } from './hooks/useBoardActivityFeed';
import { useBoardCollaboration } from './hooks/useBoardCollaboration';
import { useBoardCommentSignal } from './hooks/useBoardCommentSignal';
import { useBoardDetail } from './hooks/useBoardDetail';
import { useBoardState } from './hooks/useBoardState';
import { useDuplicateBoard } from './hooks/useDuplicateBoard';
import { useViewData } from './hooks/useViewData';
import {
  boardToDeckCsv,
  boardToDeckJson,
  encodeUtf16le,
  readBoardSnapshot,
  type DeckExportFormat,
} from './transfer/exportDeck';
import { FIELD_IDS, getBoardType, isBoardArchived } from './types';
import { moveWithinColumn } from './utils/columnOrder';
import { getDoneStatusId } from './utils/taskDone';

import type { BoardInitialStructure, RecurringSpawn, StatusChange } from './hooks/useBoardState';
import type { QuickFilter } from './hooks/useViewData';
import type { CellValue, Row, ViewLayout } from './types';
import type { HocuspocusProvider } from '@hocuspocus/provider';
import type { Doc } from 'yjs';

import { cn } from '@/utils/cn';
import { startTabLink } from '@/utils/startpage';

const LazyBoardAssistantPanel = lazy(() =>
  import('./BoardAssistantPanel').then((m) => ({ default: m.BoardAssistantPanel }))
);

interface EmbeddedBoardProps {
  boardId: string;
  onLeave: () => void;
  /** Hier zeigt das Board Suche, Filter und Menü; null, bis das Element steht. */
  toolsSlot: HTMLElement | null;
}

interface BoardContentProps {
  /** Eingebettet in eine andere Seite: das Board füllt deren Fläche statt des Fensters. */
  embedded?: EmbeddedBoardProps;
}

function BoardContent({ embedded }: BoardContentProps) {
  const params = useParams<{ id: string }>();
  const id = embedded?.boardId ?? params.id;
  const height = embedded ? 'h-full' : 'h-dvh';
  const user = useAuthStore((s) => s.user);
  const navigate = useNavigate();
  const location = useLocation();

  const generatedStructure =
    (location.state as { generatedStructure?: BoardInitialStructure } | null)?.generatedStructure ??
    null;

  const { data: board, isLoading } = useBoardDetail(id);

  useDocumentTitle(embedded ? null : board?.title);

  // useBoardsTyped mutations invalidate ['boards'], which prefix-matches and refreshes
  // this board's detail query (['boards', id]) too.
  const { deleteBoard, updateBoard } = useBoardsTyped();
  // Board-level activity events (A8) + watcher notifications (A9). enabled:false —
  // here we only need the record mutation, not the feed query.
  const { recordBoardEvent } = useBoardActivityFeed(id, false);
  const duplicateBoard = useDuplicateBoard(id);

  const [activityOpen, setActivityOpen] = useState(false);

  // Deleting the board we are looking at has to leave this page, and where
  // "away" is depends on the host: in the app's WebView `/workplace` is not a
  // way out but a chrome-less dead end (`RouteComponent` forces `noChrome`
  // while embedded), reachable only via the host's own close button.
  const leavePage = useHostAwareBack(startTabLink('arbeiten'));
  const leaveBoard = embedded?.onLeave ?? leavePage;
  const showTrashUndo = useTrashUndoToast();
  const handleDelete = useCallback(() => {
    if (!id) return;
    const title = board?.title ?? null;
    deleteBoard.mutate(id, {
      onSuccess: () => {
        leaveBoard();
        showTrashUndo({ kind: 'collaborative_document', id, title });
      },
    });
  }, [deleteBoard, id, leaveBoard, board?.title, showTrashUndo]);
  const handleArchiveToggle = useCallback(() => {
    if (!id) return;
    const willArchive = !board || !isBoardArchived(board);
    updateBoard.mutate({ id, is_archived: willArchive });
    recordBoardEvent.mutate({ type: willArchive ? 'board_archived' : 'board_restored' });
  }, [updateBoard, id, board, recordBoardEvent]);
  const handleRename = useCallback(
    (title: string) => {
      if (!id) return;
      updateBoard.mutate({ id, title });
      recordBoardEvent.mutate({ type: 'board_renamed', payload: { title } });
    },
    [updateBoard, id, recordBoardEvent]
  );
  const handleSaveDescription = useCallback(
    (description: string) => {
      if (!id) return;
      updateBoard.mutate({ id, description });
    },
    [updateBoard, id]
  );
  const handleDuplicate = useCallback(() => {
    duplicateBoard.mutate(undefined, {
      onSuccess: (body) => {
        if (!body) return;
        void navigate(`/boards/${body.board.id}`, {
          state: { generatedStructure: body.generatedStructure },
        });
      },
    });
  }, [duplicateBoard, navigate]);

  const { ydoc, provider, isConnected, isSynced, isLocalLoaded, authError, isReadOnly } =
    useBoardCollaboration(id || '');
  // useBoardState shows nothing before a server sync, cached copy or not.
  const syncGate = useSyncGate(provider, isSynced, ydoc, isLocalLoaded);
  const offline = syncGate !== 'waiting' && !isSynced;
  // Live comments: refetch a card's thread when the backend signals a change.
  useBoardCommentSignal(ydoc, id);

  // Export in Decks Formaten, gelesen direkt aus dem Yjs-Dokument wie beim Whiteboard-Export.
  const boardTitle = board?.title ?? 'Board';
  const handleExport = useCallback(
    (format: DeckExportFormat) => {
      const snapshot = readBoardSnapshot(ydoc);
      const name = slugifyName(boardTitle, 'board');
      if (format === 'json') {
        const json = JSON.stringify(boardToDeckJson(snapshot, boardTitle), null, 2);
        void downloadFile(json, `${name}.json`, 'application/json');
      } else {
        const blob = new Blob([encodeUtf16le(boardToDeckCsv(snapshot))], {
          type: 'text/csv;charset=UTF-16LE',
        });
        void downloadBlob(blob, `${name}.csv`);
      }
    },
    [ydoc, boardTitle]
  );

  useEffect(() => {
    if (!authError) return;
    const message = getAuthErrorMessage(authError);
    if (message) {
      void import('sonner').then(({ toast }) => toast.error(message));
    }
  }, [authError]);

  if (isLoading) {
    return (
      <div className={cn('relative flex flex-col bg-background', height)}>
        {!embedded && <DottedBackground />}
        <div className="z-10 p-md sm:p-lg">
          <Skeleton className="h-8 w-48 rounded-md bg-grey-200 dark:bg-grey-800 mb-lg" />
          <div className="flex gap-5">
            <Skeleton className="h-[400px] w-[280px] rounded-xl bg-grey-100 dark:bg-grey-800/60" />
            <Skeleton className="h-[250px] w-[280px] rounded-xl bg-grey-100 dark:bg-grey-800/60" />
            <Skeleton className="h-[320px] w-[280px] rounded-xl bg-grey-100 dark:bg-grey-800/60" />
          </div>
        </div>
      </div>
    );
  }

  if (!board) {
    return (
      <div className={cn('relative flex items-center justify-center bg-background', height)}>
        {!embedded && <DottedBackground />}
        <span className="z-10 text-grey-500">Board nicht gefunden</span>
      </div>
    );
  }

  const boardType = getBoardType(board);
  const isWhiteboard = boardType === 'whiteboard';

  const headerProps = {
    title: board.title,
    boardId: board.id,
    isConnected: isConnected,
    isSynced: isSynced,
    isArchived: isBoardArchived(board),
    readOnly: isReadOnly,
    provider: provider,
    onDelete: handleDelete,
    onArchiveToggle: handleArchiveToggle,
    onRename: handleRename,
    onOpenActivity: isWhiteboard ? undefined : () => setActivityOpen(true),
    onDuplicate: handleDuplicate,
    onExport: isWhiteboard ? undefined : handleExport,
    description: board.description ?? '',
    onSaveDescription: isWhiteboard ? undefined : handleSaveDescription,
    ...(embedded && { toolsSlot: embedded.toolsSlot }),
  };

  return (
    <div className={cn('relative flex flex-col bg-background', height)}>
      {!isWhiteboard && !embedded && <DottedBackground />}
      {(offline || isWhiteboard) && <BoardInlineHeader {...headerProps} floating={isWhiteboard} />}
      {offline ? (
        <CollabUnavailable provider={provider} />
      ) : isWhiteboard ? (
        <WhiteboardView
          ydoc={ydoc}
          provider={provider}
          isSynced={isSynced}
          readOnly={isReadOnly}
          title={board.title}
          comments={
            user?.id
              ? {
                  boardId: board.id,
                  user: {
                    id: String(user.id),
                    name: user.display_name ?? '',
                    avatarRobotId: Number(user.avatar_robot_id) || 1,
                  },
                }
              : undefined
          }
        />
      ) : (
        <BoardViewContent
          ydoc={ydoc}
          isSynced={isSynced}
          isLocked={!!authError || isReadOnly}
          readOnly={isReadOnly}
          provider={provider}
          generatedStructure={generatedStructure}
          currentUserId={String(user?.id || '')}
          userId={user?.id ? String(user.id) : null}
          userName={user?.display_name ?? null}
          boardId={board.id}
          boardTitle={board.title}
          activityOpen={activityOpen}
          onActivityOpenChange={setActivityOpen}
          renderHeader={(slots) => <BoardInlineHeader {...headerProps} {...slots} />}
        />
      )}
    </div>
  );
}

/** The chat pill sits in the bottom-left corner; floating neighbours move up. */
function ChatToggleCornerReservation() {
  useScreenCornerReservation({ corner: 'bottom-left', vertical: '4.5rem' });
  return null;
}

function BoardViewContent({
  ydoc,
  isSynced,
  isLocked,
  readOnly,
  provider,
  generatedStructure,
  currentUserId,
  userId,
  userName,
  boardId,
  boardTitle,
  activityOpen,
  onActivityOpenChange,
  renderHeader,
}: {
  ydoc: Doc;
  isSynced: boolean;
  isLocked: boolean;
  readOnly: boolean;
  provider: HocuspocusProvider | null;
  generatedStructure: BoardInitialStructure | null;
  currentUserId: string;
  userId: string | null;
  userName: string | null;
  boardId: string;
  boardTitle: string;
  activityOpen: boolean;
  onActivityOpenChange: (open: boolean) => void;
  /** The page's header, with this view's switcher and search/filter in its slots. */
  renderHeader: (slots: {
    viewMenu?: (entriesOnly: boolean) => ReactNode;
    viewTools?: ReactNode;
  }) => ReactNode;
}) {
  const boardState = useBoardState(ydoc, isSynced, generatedStructure, isLocked);
  const [activeViewId, setActiveViewId] = useState('view-kanban-default');
  const [selectedRow, setSelectedRow] = useState<Row | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const [fieldsOpen, setFieldsOpen] = useState(false);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [assistantMounted, setAssistantMounted] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [quickFilters, setQuickFilters] = useState<QuickFilter[]>([]);
  const [includeArchived, setIncludeArchived] = useState(false);
  const chatToggleRef = useRef<HTMLButtonElement>(null);
  const closeAssistant = useCallback(() => {
    setAssistantOpen(false);
    chatToggleRef.current?.focus();
  }, []);

  // Deep-link to a specific card via `?card=<rowId>` (e.g. from an assignment /
  // comment notification). Resolve against ALL rows so quick-filters/archived
  // don't hide the target, then open the detail panel for the matching layout.
  const [searchParams, setSearchParams] = useSearchParams();
  const deepLinkCardId = searchParams.get('card');
  const deepLinkRow = useMemo(
    () => (deepLinkCardId ? (boardState.rows.find((r) => r.id === deepLinkCardId) ?? null) : null),
    [deepLinkCardId, boardState.rows]
  );
  const consumeDeepLink = useCallback(() => {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete('card');
        return next;
      },
      { replace: true }
    );
  }, [setSearchParams]);

  const toggleQuickFilter = useCallback((filter: QuickFilter) => {
    setQuickFilters((prev) =>
      prev.includes(filter) ? prev.filter((f) => f !== filter) : [...prev, filter]
    );
  }, []);

  const { activeView, fields, filteredRows, groups, swimlanes } = useViewData({
    fields: boardState.fields,
    rows: boardState.rows,
    views: boardState.views,
    activeViewId,
    searchQuery,
    quickFilters,
    includeArchived,
    currentUserId: currentUserId || undefined,
    currentUserName: userName ?? undefined,
  });

  const quickFilterState = {
    search: searchQuery,
    onSearchChange: setSearchQuery,
    quickFilters,
    onToggleQuickFilter: toggleQuickFilter,
    hasUser: Boolean(currentUserId || userName),
    includeArchived,
    onToggleArchived: () => setIncludeArchived((v) => !v),
  };
  // Counted outside expert mode too: the rules still filter the board there.
  const ruleCount = activeView?.filters.length ?? 0;

  // Mirror a recurring follow-up card's due date into the relational table the
  // reminder worker scans (Yjs cells aren't queryable in SQL).
  const recordSpawns = useCallback(
    (spawned: RecurringSpawn[]) => {
      for (const card of spawned) {
        void getContractsClient()
          .boardActivity.recordActivity({
            params: { boardId, cardId: card.rowId },
            body: { type: 'due_changed', payload: { dueDate: card.dueDate } },
          })
          .catch(() => {});
      }
    },
    [boardId]
  );

  const handleDragReorder = useCallback(
    (rows: Row[], groupByFieldId: string) => {
      recordSpawns(boardState.onDragReorder(rows, groupByFieldId));
    },
    [boardState, recordSpawns]
  );

  // Single-pointer alternative to dragging a card within its column (WCAG 2.5.7):
  // swaps two neighbours in the displayed order and persists it via the same
  // path as the drag reorder. Only where that order is the stored order.
  const columnOrder = useMemo<ColumnOrder | null>(() => {
    const groupBy = activeView?.groupByFieldId;
    const ordered =
      !!groupBy &&
      !swimlanes &&
      (activeView?.layout === 'kanban' || activeView?.layout === 'list') &&
      (activeView?.sorts.length ?? 0) === 0;
    if (!ordered) return null;
    const locate = (row: Row) => {
      const group = groups.find((g) => g.rows.some((r) => r.id === row.id));
      return group ? { group, index: group.rows.findIndex((r) => r.id === row.id) } : null;
    };
    return {
      position: (row) => {
        const hit = locate(row);
        return hit
          ? { index: hit.index, count: hit.group.rows.length, columnName: hit.group.groupName }
          : null;
      },
      move: (row, direction) => {
        const rows = moveWithinColumn(groups, row.id, direction);
        if (rows) handleDragReorder(rows, groupBy);
      },
    };
  }, [activeView, swimlanes, groups, handleDragReorder]);

  const queryClient = useQueryClient();
  const { setRowStatus, setRowDone, updateRowCell } = boardState;
  const recordStatusChange = useCallback(
    (rowId: string, change: StatusChange | null) => {
      if (!change) return;
      recordSpawns(change.spawned);
      if (!change.completed && !change.reopened) return;
      void getContractsClient()
        .boardActivity.recordActivity({
          params: { boardId, cardId: rowId },
          body: { type: change.completed ? 'card_completed' : 'card_reopened' },
        })
        .then(() => queryClient.invalidateQueries({ queryKey: ['board-activity', boardId, rowId] }))
        .catch(() => {});
    },
    [recordSpawns, boardId, queryClient]
  );

  const setDone = useCallback(
    (rowId: string, done: boolean) => recordStatusChange(rowId, setRowDone(rowId, done)),
    [recordStatusChange, setRowDone]
  );

  // Status writes go through setRowStatus so every path (panel "Karte verschieben",
  // list drag) keeps the done bookkeeping, recurrence and activity log in sync.
  const handleUpdateCell = useCallback(
    (rowId: string, fieldId: string, value: CellValue) => {
      if (fieldId === FIELD_IDS.STATUS && typeof value === 'string' && value) {
        recordStatusChange(rowId, setRowStatus(rowId, value));
        return;
      }
      updateRowCell(rowId, fieldId, value);
    },
    [recordStatusChange, setRowStatus, updateRowCell]
  );

  const doneStatusId = useMemo(() => getDoneStatusId(boardState.fields), [boardState.fields]);
  const taskDone = useMemo<TaskDoneValue | null>(
    () => (doneStatusId && !isLocked ? { doneStatusId, setDone } : null),
    [doneStatusId, isLocked, setDone]
  );

  const liveSelectedRow = useMemo(
    () =>
      selectedRow ? (boardState.rows.find((r) => r.id === selectedRow.id) ?? selectedRow) : null,
    [boardState.rows, selectedRow]
  );

  const handleAddView = useCallback(
    (layout: ViewLayout) => {
      const id = `view-${layout}-${Date.now()}`;
      const VIEW_NAMES: Record<ViewLayout, string> = {
        kanban: 'Kanban',
        table: 'Tabelle',
        list: 'Liste',
        calendar: 'Kalender',
        gantt: 'Gantt',
      };
      boardState.addView({
        id,
        name: VIEW_NAMES[layout],
        layout,
        groupByFieldId: layout === 'kanban' || layout === 'list' ? FIELD_IDS.STATUS : undefined,
        dateFieldId: layout === 'calendar' || layout === 'gantt' ? FIELD_IDS.DUE_DATE : undefined,
        filters: [],
        sorts: [],
        fieldSettings: boardState.fields.map((f) => ({ fieldId: f.id, visible: true })),
      });
      setActiveViewId(id);
    },
    [boardState]
  );

  const handleDeleteView = useCallback(
    (viewId: string) => {
      if (boardState.views.length <= 1) return;
      boardState.removeView(viewId);
      if (activeViewId === viewId) {
        const remaining = boardState.views.find((v) => v.id !== viewId);
        if (remaining) setActiveViewId(remaining.id);
      }
    },
    [boardState, activeViewId]
  );

  const handleDuplicateRow = useCallback(
    (rowId: string) => boardState.duplicateRow(rowId, currentUserId),
    [boardState, currentUserId]
  );

  const handleRowClick = useCallback((row: Row) => {
    setSelectedRow(row);
    setDetailOpen(true);
  }, []);

  const handleDetailClose = useCallback((open: boolean) => {
    setDetailOpen(open);
  }, []);

  const layout = activeView?.layout ?? 'kanban';

  // Non-kanban layouts own the detail panel here; kanban opens it inside
  // PlannerKanban (via the deepLinkRow prop below).
  useEffect(() => {
    if (layout !== 'kanban' && deepLinkRow) {
      // Reacts to a URL deep-link to open the detail panel, then consumes it —
      // a one-shot navigation side effect, not derived render state.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setSelectedRow(deepLinkRow);
      setDetailOpen(true);
      consumeDeepLink();
    }
  }, [layout, deepLinkRow, consumeDeepLink]);

  return (
    <BoardReadOnlyContext.Provider value={readOnly}>
      <TaskDoneProvider value={taskDone}>
        <CardContextMenu
          boardId={boardId}
          fields={fields}
          enabled={!isLocked}
          onUpdateCell={handleUpdateCell}
          onUpdateRow={boardState.updateRow}
          onDelete={boardState.deleteRow}
          onDuplicate={handleDuplicateRow}
          columnOrder={columnOrder}
        >
          {renderHeader({
            viewMenu: (entriesOnly) => (
              <ViewSwitcher
                views={boardState.views}
                activeViewId={activeViewId}
                onViewChange={setActiveViewId}
                onAddView={handleAddView}
                onDeleteView={handleDeleteView}
                onEditFields={readOnly ? undefined : () => setFieldsOpen(true)}
                entriesOnly={entriesOnly}
              />
            ),
            viewTools: (
              <>
                <BoardSearchControl search={searchQuery} onSearchChange={setSearchQuery} />
                <BoardFilterControl
                  {...quickFilterState}
                  ruleCount={ruleCount}
                  viewRules={
                    activeView ? (
                      <ViewToolbar
                        fields={fields}
                        activeView={activeView}
                        onUpdateView={boardState.updateView}
                      />
                    ) : undefined
                  }
                />
              </>
            ),
          })}
          <BoardActiveFilters
            {...quickFilterState}
            ruleCount={ruleCount}
            onClearRules={() => {
              if (activeView) boardState.updateView(activeView.id, { filters: [] });
            }}
          />

          <BoardFieldsDialog
            open={fieldsOpen}
            onOpenChange={setFieldsOpen}
            fields={boardState.fields}
            addField={boardState.addField}
            updateField={boardState.updateField}
            removeField={boardState.removeField}
          />

          <BoardActivitySheet
            boardId={boardId}
            open={activityOpen}
            onOpenChange={onActivityOpenChange}
          />

          {layout === 'kanban' && (
            <PlannerKanban
              fields={fields}
              groups={groups}
              swimlanes={swimlanes}
              activeView={activeView}
              onDragReorder={handleDragReorder}
              addRow={boardState.addRow}
              updateRow={boardState.updateRow}
              updateRowCell={handleUpdateCell}
              deleteRow={boardState.deleteRow}
              duplicateRow={boardState.duplicateRow}
              updateField={boardState.updateField}
              removeField={boardState.removeField}
              onUpdateView={boardState.updateView}
              currentUserId={currentUserId}
              boardId={boardId}
              boardTitle={boardTitle}
              provider={provider}
              deepLinkRow={layout === 'kanban' ? deepLinkRow : null}
              onDeepLinkConsumed={consumeDeepLink}
            />
          )}

          {layout === 'table' && (
            <BoardTableView
              fields={fields}
              rows={filteredRows}
              onRowClick={handleRowClick}
              onCellUpdate={handleUpdateCell}
            />
          )}

          {layout === 'list' && (
            <BoardListView
              fields={fields}
              groups={groups}
              onRowClick={handleRowClick}
              onCellUpdate={handleUpdateCell}
            />
          )}

          {layout === 'calendar' && (
            <BoardCalendarView
              fields={fields}
              rows={filteredRows}
              activeView={activeView}
              onRowClick={handleRowClick}
              boardId={boardId}
            />
          )}

          {layout === 'gantt' && (
            <BoardGanttView
              fields={fields}
              rows={filteredRows}
              activeView={activeView}
              onRowClick={handleRowClick}
              onCellUpdate={readOnly ? undefined : handleUpdateCell}
            />
          )}

          {layout !== 'kanban' && (
            <CardDetailPanel
              row={liveSelectedRow}
              fields={fields}
              open={detailOpen}
              onOpenChange={handleDetailClose}
              onUpdateCell={handleUpdateCell}
              onUpdateRow={boardState.updateRow}
              onDelete={boardState.deleteRow}
              onDuplicate={handleDuplicateRow}
              onUpdateField={boardState.updateField}
              boardId={boardId}
              boardTitle={boardTitle}
              currentUserId={currentUserId}
              showEndDate={boardState.views.some((v) => v.layout === 'gantt')}
            />
          )}

          {/* Chat — for everyone who may edit, once the board state is synced. */}
          {isSynced && userId && !readOnly && (
            <>
              <ChatToggleCornerReservation />
              <PillButton
                ref={chatToggleRef}
                className="ec-pill ec-fab absolute z-20 left-4 bottom-3 max-md:left-3 max-md:bottom-4"
                aria-label="Chat"
                aria-expanded={assistantOpen}
                onClick={() => {
                  setAssistantMounted(true);
                  setAssistantOpen((open) => !open);
                }}
              >
                <FiMessageSquare />
                <span className="max-md:hidden">Chat</span>
              </PillButton>
              {assistantMounted && (
                <EditorChatPanel
                  open={assistantOpen}
                  onClose={closeAssistant}
                  closeLabel="Chat schließen"
                  placement="floating"
                >
                  <Suspense fallback={null}>
                    <LazyBoardAssistantPanel
                      boardId={boardId}
                      userId={userId}
                      userName={userName}
                      boardTitle={boardTitle}
                      boardState={boardState}
                      groupByFieldId={activeView?.groupByFieldId ?? FIELD_IDS.STATUS}
                      isOpen={assistantOpen}
                    />
                  </Suspense>
                </EditorChatPanel>
              )}
            </>
          )}
        </CardContextMenu>
      </TaskDoneProvider>
    </BoardReadOnlyContext.Provider>
  );
}

/** Das Board als Teil einer anderen Seite (Projekt → Aufgaben); die Höhe gibt der Rahmen vor. */
export function EmbeddedBoard(embedded: EmbeddedBoardProps) {
  return (
    <BoardEmbedContext value={true}>
      <BoardPage embedded={embedded} />
    </BoardEmbedContext>
  );
}

function BoardPage({ embedded }: BoardContentProps) {
  return (
    <DocsProvider adapter={webAppDocsAdapter}>
      <ErrorBoundary>
        <ConfirmDialogProvider>
          <BoardContent {...(embedded && { embedded })} />
        </ConfirmDialogProvider>
      </ErrorBoundary>
    </DocsProvider>
  );
}

export default withAuthRequired(BoardPage, {
  title: 'Board',
});
