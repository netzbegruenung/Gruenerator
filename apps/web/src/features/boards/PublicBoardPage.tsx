import { CollabUnavailable, getAuthErrorMessage, useSyncGate } from '@gruenerator/collab';
import { DocsProvider } from '@gruenerator/docs';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';

import { DottedBackground } from '../../components/common/DottedBackground';
import ErrorBoundary from '../../components/ErrorBoundary';
import { webAppDocsAdapter } from '../docs/docsAdapter';

import { PlannerKanban } from './components/PlannerKanban';
import { WhiteboardView } from './components/WhiteboardView';
import { BoardReadOnlyContext } from './context/BoardReadOnlyContext';
import { useBoardCollaboration } from './hooks/useBoardCollaboration';
import { useBoardState } from './hooks/useBoardState';
import { usePublicBoard } from './hooks/usePublicBoard';
import { useViewData } from './hooks/useViewData';
import { getBoardType } from './types';

import type { HocuspocusProvider } from '@hocuspocus/provider';
import type { Doc } from 'yjs';

function PublicBoardContent() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const { data: board, isLoading, error } = usePublicBoard(id);

  const {
    ydoc,
    provider,
    isSynced,
    isLocalLoaded,
    authError,
    isReadOnly: isReadOnlyConnection,
  } = useBoardCollaboration(id || '');
  // useBoardState shows nothing before a server sync, cached copy or not.
  const syncGate = useSyncGate(provider, isSynced, ydoc, isLocalLoaded);
  const offline = syncGate !== 'waiting' && !isSynced;

  if (isLoading) {
    return (
      <div className="relative flex flex-col h-dvh bg-background">
        <DottedBackground />
        <div className="flex items-center justify-center flex-1">
          <div className="size-6 animate-spin rounded-full border-2 border-grey-200 border-t-primary-500" />
        </div>
      </div>
    );
  }

  if (error || !board) {
    return (
      <div className="relative flex items-center justify-center h-dvh bg-background">
        <DottedBackground />
        <div className="z-10 text-center">
          <h2 className="text-xl font-semibold text-foreground-heading mb-sm">
            Board nicht verfügbar
          </h2>
          <p className="text-grey-500 mb-md">Dieses Board ist nicht öffentlich zugänglich.</p>
          <button
            onClick={() => navigate('/')}
            className="px-4 py-2 text-sm font-medium rounded-lg bg-primary-600 text-white hover:bg-primary-700 border-none cursor-pointer transition-colors"
          >
            Zur Startseite
          </button>
        </div>
      </div>
    );
  }

  if (authError) {
    return (
      <div className="relative flex items-center justify-center h-dvh bg-background">
        <DottedBackground />
        <div className="z-10 text-center">
          <h2 className="text-xl font-semibold text-foreground-heading mb-sm">{board.title}</h2>
          <p className="text-grey-500 mb-md">
            {getAuthErrorMessage(authError) || 'Dieses Board ist nicht mehr zugänglich.'}
          </p>
          <button
            onClick={() => navigate('/')}
            className="px-4 py-2 text-sm font-medium rounded-lg bg-primary-600 text-white hover:bg-primary-700 border-none cursor-pointer transition-colors"
          >
            Zur Startseite
          </button>
        </div>
      </div>
    );
  }

  if (board.share_mode === 'authenticated') {
    return (
      <div className="relative flex items-center justify-center h-dvh bg-background">
        <DottedBackground />
        <div className="z-10 text-center">
          <h2 className="text-xl font-semibold text-foreground-heading mb-sm">{board.title}</h2>
          <p className="text-grey-500 mb-md">Dieses Board erfordert eine Anmeldung.</p>
          <button
            onClick={() => navigate(`/boards/${id}`)}
            className="px-4 py-2 text-sm font-medium rounded-lg bg-primary-600 text-white hover:bg-primary-700 border-none cursor-pointer transition-colors"
          >
            Anmelden
          </button>
        </div>
      </div>
    );
  }

  const boardType = getBoardType(board);
  const isWhiteboard = boardType === 'whiteboard';
  // The server's verdict wins; `share_permission` covers the moments before it arrives.
  const isReadOnly = isReadOnlyConnection || board.share_permission === 'viewer';

  return (
    <div className="relative flex flex-col h-dvh bg-background">
      {!isWhiteboard && <DottedBackground />}
      <div className="z-10 flex w-full items-center justify-between px-sm py-xs">
        <div className="flex items-center gap-sm">
          <h1 className="text-sm font-bold tracking-tight text-foreground-heading m-0 truncate">
            {board.title}
          </h1>
          {isReadOnly && (
            <span className="text-xs text-grey-400 bg-grey-100 dark:bg-grey-800 px-2 py-0.5 rounded">
              Nur Ansicht
            </span>
          )}
        </div>
      </div>
      {offline ? (
        <CollabUnavailable provider={provider} />
      ) : isWhiteboard ? (
        <WhiteboardView
          ydoc={ydoc}
          provider={provider}
          isSynced={isSynced}
          readOnly={isReadOnly}
          title={board.title}
        />
      ) : (
        <BoardReadOnlyContext.Provider value={isReadOnly}>
          <PublicKanbanContent
            ydoc={ydoc}
            isSynced={isSynced}
            isLocked={isReadOnly}
            provider={provider}
            boardTitle={board.title}
          />
        </BoardReadOnlyContext.Provider>
      )}
    </div>
  );
}

function PublicKanbanContent({
  ydoc,
  isSynced,
  isLocked,
  provider,
  boardTitle,
}: {
  ydoc: Doc;
  isSynced: boolean;
  isLocked: boolean;
  provider: HocuspocusProvider | null;
  boardTitle: string;
}) {
  const boardState = useBoardState(ydoc, isSynced, null, isLocked);
  const [activeViewId] = useState('view-kanban-default');

  const { activeView, fields, groups } = useViewData({
    fields: boardState.fields,
    rows: boardState.rows,
    views: boardState.views,
    activeViewId,
  });

  return (
    <PlannerKanban
      fields={fields}
      groups={groups}
      activeView={activeView}
      onDragReorder={boardState.onDragReorder}
      addRow={boardState.addRow}
      updateRow={boardState.updateRow}
      updateRowCell={boardState.updateRowCell}
      deleteRow={boardState.deleteRow}
      duplicateRow={boardState.duplicateRow}
      updateField={boardState.updateField}
      removeField={boardState.removeField}
      onUpdateView={boardState.updateView}
      currentUserId=""
      boardTitle={boardTitle}
      provider={provider}
    />
  );
}

export default function PublicBoardPage() {
  return (
    <DocsProvider adapter={webAppDocsAdapter}>
      <ErrorBoundary>
        <PublicBoardContent />
      </ErrorBoundary>
    </DocsProvider>
  );
}
