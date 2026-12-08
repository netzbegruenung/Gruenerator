import { EditorChatPanel } from '@gruenerator/chat';
import { CollabUnavailable, getAuthErrorMessage, useSyncGate } from '@gruenerator/collab';
import { DocsProvider } from '@gruenerator/docs';
import { getContractsClient } from '@gruenerator/shared/api';
import { isLegacyExcalidrawDoc } from '@gruenerator/shared/boards/whiteboardDoc';
import { slugifyName } from '@gruenerator/shared/utils';
import {
  ConfirmDialogProvider,
  Fab,
  useIsMobile,
  useScreenCornerReservation,
  Skeleton,
} from '@gruenerator/ui';
import { useQueryClient } from '@tanstack/react-query';
import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { FiMessageSquare } from 'react-icons/fi';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';

import { DottedBackground } from '../../components/common/DottedBackground';
import withAuthRequired from '../../components/common/LoginRequired/withAuthRequired';
import ErrorBoundary from '../../components/ErrorBoundary';
import { useDocumentTitle } from '../../components/hooks/useDocumentTitle';
import { useBoardsTyped } from '../../hooks/useBoardsTyped';
import { useHostAwareBack } from '../../hooks/useHostAwareBack';
import useUserDefaults from '../../hooks/useUserDefaults';
import { useAuthStore } from '../../stores/authStore';
import { downloadBlob, downloadFile } from '../../utils/downloadFile';
import { webAppDocsAdapter } from '../docs/docsAdapter';
import { useTrashUndoToast } from '../trash/trashUndoToast';

import { BoardActivitySheet } from './components/board-overview/BoardActivitySheet';
import { BoardQuickBar } from './components/board-overview/BoardQuickBar';
import { BoardSettingsSheet } from './components/board-overview/BoardSettingsSheet';
import {
  BoardSettingsOverlay,
  type BoardSettingsSection,
} from './components/board-overview/settings/BoardSettingsOverlay';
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

import { startTabLink } from '@/utils/startpage';

const LazyBoardAssistantPanel = lazy(() =>
  import('./BoardAssistantPanel').then((m) => ({ default: m.BoardAssistantPanel }))
);

function BoardContent() {
  const { id } = useParams<{ id: string }>();
  const user = useAuthStore((s) => s.user);
  const navigate = useNavigate();
  const location = useLocation();
  const { get: getBoardsDefault, set: setBoardsDefault } = useUserDefaults<boolean>('boards');
  const expertMode = getBoardsDefault('expertMode', false);
  const handleExpertModeToggle = useCallback(() => {
    void setBoardsDefault('expertMode', !expertMode);
  }, [expertMode, setBoardsDefault]);

  const generatedStructure =
    (location.state as { generatedStructure?: BoardInitialStructure } | null)?.generatedStructure ??
    null;

  const { data: board, isLoading } = useBoardDetail(id);

  useDocumentTitle(board?.title);

  // useBoardsTyped mutations invalidate ['boards'], which prefix-matches and refreshes
  // this board's detail query (['boards', id]) too.
  const { deleteBoard, updateBoard } = useBoardsTyped();
  // Board-level activity events (A8) + watcher notifications (A9). enabled:false —
  // here we only need the record mutation, not the feed query.
  const { recordBoardEvent } = useBoardActivityFeed(id, false);
  const duplicateBoard = useDuplicateBoard(id);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [activityOpen, setActivityOpen] = useState(false);
  const [fullSettings, setFullSettings] = useState<{
    open: boolean;
    section: BoardSettingsSection;
  }>({ open: false, section: 'general' });
  const openFullSettings = useCallback(
    (section: BoardSettingsSection = 'general') => setFullSettings({ open: true, section }),
    []
  );

  // Deleting the board we are looking at has to leave this page, and where
  // "away" is depends on the host: in the app's WebView `/workplace` is not a
  // way out but a chrome-less dead end (`RouteComponent` forces `noChrome`
  // while embedded), reachable only via the host's own close button.
  const leaveBoard = useHostAwareBack(startTabLink('arbeiten'));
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
      <div className="relative flex flex-col h-dvh bg-background">
        <DottedBackground />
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
      <div className="relative flex items-center justify-center h-dvh bg-background">
        <DottedBackground />
        <span className="z-10 text-grey-500">Board nicht gefunden</span>
      </div>
    );
  }

  const boardType = getBoardType(board);
  const isWhiteboard = boardType === 'whiteboard';
  // A legacy Excalidraw drawing is download-only; its copy would come out empty
  // (copyWhiteboardDoc carries only the ggraphic page). Goes with the Excalidraw cleanup.
  const isLegacyWhiteboard = isWhiteboard && isSynced && isLegacyExcalidrawDoc(ydoc);

  return (
    <div className="relative flex flex-col h-dvh bg-background">
      {!isWhiteboard && <DottedBackground />}
      <BoardInlineHeader
        title={board.title}
        boardId={board.id}
        isConnected={isConnected}
        isSynced={isSynced}
        isArchived={isBoardArchived(board)}
        readOnly={isReadOnly}
        expertMode={expertMode}
        provider={provider}
        onDelete={handleDelete}
        onArchiveToggle={handleArchiveToggle}
        onExpertModeToggle={handleExpertModeToggle}
        onRename={handleRename}
        onOpenSettings={isWhiteboard ? undefined : () => setSettingsOpen(true)}
        onOpenActivity={isWhiteboard ? undefined : () => setActivityOpen(true)}
        onDuplicate={isLegacyWhiteboard ? undefined : handleDuplicate}
        onExport={isWhiteboard ? undefined : handleExport}
        onOpenFullSettings={isWhiteboard ? undefined : openFullSettings}
        compact={isWhiteboard}
      />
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
          boardDescription={board.description ?? ''}
          expertMode={expertMode}
          settingsOpen={settingsOpen}
          onSettingsOpenChange={setSettingsOpen}
          activityOpen={activityOpen}
          onActivityOpenChange={setActivityOpen}
          onSaveDescription={handleSaveDescription}
          isArchived={isBoardArchived(board)}
          fullSettings={fullSettings}
          onFullSettingsChange={setFullSettings}
          onRename={handleRename}
          onArchiveToggle={handleArchiveToggle}
          onDelete={handleDelete}
          onDuplicate={handleDuplicate}
        />
      )}
    </div>
  );
}

// `w-80` der Assistenten-Leiste, siehe unten.
const ASSISTANT_PANEL_CORNERS = ['top-right', 'bottom-right'] as const;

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
  boardDescription,
  expertMode,
  settingsOpen,
  onSettingsOpenChange,
  activityOpen,
  onActivityOpenChange,
  onSaveDescription,
  isArchived,
  fullSettings,
  onFullSettingsChange,
  onRename,
  onArchiveToggle,
  onDelete,
  onDuplicate,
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
  boardDescription: string;
  expertMode: boolean;
  settingsOpen: boolean;
  onSettingsOpenChange: (open: boolean) => void;
  activityOpen: boolean;
  onActivityOpenChange: (open: boolean) => void;
  onSaveDescription: (value: string) => void;
  isArchived: boolean;
  fullSettings: { open: boolean; section: BoardSettingsSection };
  onFullSettingsChange: (next: { open: boolean; section: BoardSettingsSection }) => void;
  onRename: (title: string) => void;
  onArchiveToggle: () => void;
  onDelete: () => void;
  onDuplicate: () => void;
}) {
  const boardState = useBoardState(ydoc, isSynced, generatedStructure, isLocked);
  const [activeViewId, setActiveViewId] = useState('view-kanban-default');
  const [selectedRow, setSelectedRow] = useState<Row | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [assistantMounted, setAssistantMounted] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [quickFilters, setQuickFilters] = useState<QuickFilter[]>([]);
  const [includeArchived, setIncludeArchived] = useState(false);
  const isMobile = useIsMobile();

  // Das offene Assistenten-Panel belegt die ganze rechte Kante; unter `md`
  // deckt es den Bildschirm. Schwebende Nachbarn weichen aus bzw. verschwinden.
  useScreenCornerReservation({
    corner: ASSISTANT_PANEL_CORNERS,
    horizontal: '20rem',
    blocked: isMobile,
    active: assistantOpen,
  });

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
          <BoardQuickBar
            search={searchQuery}
            onSearchChange={setSearchQuery}
            quickFilters={quickFilters}
            onToggleQuickFilter={toggleQuickFilter}
            hasUser={Boolean(currentUserId || userName)}
            includeArchived={includeArchived}
            onToggleArchived={() => setIncludeArchived((v) => !v)}
          />

          <BoardSettingsSheet
            boardId={boardId}
            boardTitle={boardTitle}
            open={settingsOpen}
            onOpenChange={onSettingsOpenChange}
            description={boardDescription}
            onSaveDescription={onSaveDescription}
            fields={boardState.fields}
            rows={filteredRows}
            onOpenFullSettings={() => onFullSettingsChange({ open: true, section: 'general' })}
          />

          <BoardSettingsOverlay
            open={fullSettings.open}
            onOpenChange={(open) => onFullSettingsChange({ ...fullSettings, open })}
            section={fullSettings.section}
            onSectionChange={(section) => onFullSettingsChange({ ...fullSettings, section })}
            boardId={boardId}
            boardTitle={boardTitle}
            description={boardDescription}
            isArchived={isArchived}
            fields={boardState.fields}
            views={boardState.views}
            addField={boardState.addField}
            updateField={boardState.updateField}
            removeField={boardState.removeField}
            onAddView={handleAddView}
            onRemoveView={handleDeleteView}
            onRename={onRename}
            onSaveDescription={onSaveDescription}
            onArchiveToggle={onArchiveToggle}
            onDuplicate={onDuplicate}
            onDelete={onDelete}
          />

          <BoardActivitySheet
            boardId={boardId}
            open={activityOpen}
            onOpenChange={onActivityOpenChange}
          />

          {expertMode && boardState.views.length > 0 && (
            <>
              <ViewSwitcher
                views={boardState.views}
                activeViewId={activeViewId}
                onViewChange={setActiveViewId}
                onAddView={handleAddView}
                onDeleteView={handleDeleteView}
              />
              <ViewToolbar
                fields={fields}
                activeView={activeView}
                onUpdateView={boardState.updateView}
              />
            </>
          )}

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
              expertMode={expertMode}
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
              expertMode={expertMode}
              showEndDate={boardState.views.some((v) => v.layout === 'gantt')}
            />
          )}

          {/* AI assistant — expert-only, and only once the board state is synced and a user is present. */}
          {isSynced && userId && expertMode && !readOnly && (
            <>
              {/* Hidden while the panel is open — the fixed panel overlays the FAB's
              corner (composer/send button), and the panel has its own close button. */}
              {!assistantOpen && (
                <Fab
                  icon={<FiMessageSquare />}
                  aria-label="KI-Board-Assistent öffnen"
                  title="KI-Board-Assistent"
                  onClick={() => {
                    setAssistantMounted(true);
                    setAssistantOpen(true);
                  }}
                />
              )}
              {assistantMounted && (
                <EditorChatPanel
                  open={assistantOpen}
                  onClose={() => setAssistantOpen(false)}
                  closeLabel="Assistent schließen"
                  placement="overlay"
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

function BoardPage() {
  return (
    <DocsProvider adapter={webAppDocsAdapter}>
      <ErrorBoundary>
        <ConfirmDialogProvider>
          <BoardContent />
        </ConfirmDialogProvider>
      </ErrorBoundary>
    </DocsProvider>
  );
}

export default withAuthRequired(BoardPage, {
  title: 'Board',
});
