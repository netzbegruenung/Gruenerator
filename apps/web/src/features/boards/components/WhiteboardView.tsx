import { hasWhiteboardPage, isLegacyExcalidrawDoc } from '@gruenerator/shared/boards/whiteboardDoc';
import { slugifyName } from '@gruenerator/shared/utils';
import { lazy, Suspense, useCallback, useSyncExternalStore } from 'react';

import { useAuthStore } from '../../../stores/authStore';
import { downloadBlob } from '../../../utils/downloadFile';
import '../../image-studio/canvasHost';

import { WhiteboardCommentPins, type WhiteboardCommentUser } from './WhiteboardCommentPins';
import { WhiteboardUnavailable } from './WhiteboardUnavailable';

import type { WhiteboardOverlayApi } from '@gruenerator/canvas-editor/whiteboard';
import type { HocuspocusProvider } from '@hocuspocus/provider';
import type { Doc } from 'yjs';

const WhiteboardEditor = lazy(() =>
  import('@gruenerator/canvas-editor/whiteboard').then((m) => ({ default: m.WhiteboardEditor }))
);

interface WhiteboardViewProps {
  ydoc: Doc;
  provider: HocuspocusProvider | null;
  isSynced: boolean;
  readOnly: boolean;
  title: string;
  /** Pins comments to elements; absent where the viewer has no comment access (public link). */
  comments?: { boardId: string; user: WhiteboardCommentUser };
}

function Loading() {
  return (
    <div className="flex flex-1 items-center justify-center">
      <div className="size-6 animate-spin rounded-full border-2 border-grey-200 border-t-primary-500" />
    </div>
  );
}

/** Follows whether the document holds a whiteboard page (an editor may seed it while we look). */
function useHasWhiteboardPage(ydoc: Doc): boolean {
  const subscribe = useCallback(
    (notify: () => void) => {
      ydoc.on('update', notify);
      return () => ydoc.off('update', notify);
    },
    [ydoc]
  );
  return useSyncExternalStore(
    subscribe,
    () => hasWhiteboardPage(ydoc),
    () => false
  );
}

/**
 * Whiteboard of a board. Decided after the first sync: a drawing from the removed Excalidraw
 * editor (non-empty legacy `elements`, no whiteboard page) stays downloadable and is never seeded
 * over; everything else, an empty document included, is a whiteboard.
 */
export function WhiteboardView({
  ydoc,
  provider,
  isSynced,
  readOnly,
  title,
  comments,
}: WhiteboardViewProps) {
  const onExported = useCallback(
    (blob: Blob, format: 'png' | 'pdf') => {
      void downloadBlob(blob, `${slugifyName(title, 'whiteboard')}.${format}`);
    },
    [title]
  );

  const hasPage = useHasWhiteboardPage(ydoc);
  const userLocale = useAuthStore((s) => s.locale) ?? 'de-DE';

  const commentsBoardId = comments?.boardId ?? null;
  const commentsUser = comments?.user ?? null;
  const renderOverlay = useCallback(
    (overlay: WhiteboardOverlayApi) =>
      commentsBoardId && commentsUser ? (
        <WhiteboardCommentPins
          overlay={overlay}
          ydoc={ydoc}
          boardId={commentsBoardId}
          user={commentsUser}
        />
      ) : null,
    [ydoc, commentsBoardId, commentsUser]
  );

  if (!isSynced) return <Loading />;
  if (isLegacyExcalidrawDoc(ydoc)) {
    return <WhiteboardUnavailable ydoc={ydoc} isSynced={isSynced} title={title} />;
  }
  // A viewer never seeds the board, so a board nobody has opened yet has nothing to show.
  if (readOnly && !hasPage) {
    return (
      <div role="status" className="flex flex-1 items-center justify-center px-md">
        <p className="m-0 text-sm text-grey-500 dark:text-grey-300">
          Dieses Whiteboard ist noch leer.
        </p>
      </div>
    );
  }
  return (
    <Suspense fallback={<Loading />}>
      <WhiteboardEditor
        ydoc={ydoc}
        provider={provider}
        isSynced={isSynced}
        readOnly={readOnly}
        title={title}
        lang={userLocale}
        onExported={onExported}
        renderOverlay={commentsBoardId ? renderOverlay : undefined}
      />
    </Suspense>
  );
}
