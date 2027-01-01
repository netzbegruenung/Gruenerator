import {
  whiteboardElementIndex,
  type WhiteboardElementInfo,
} from '@gruenerator/shared/boards/whiteboardDoc';
import { useCallback, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { PiArrowLeft, PiChatCircleText, PiChatsCircle, PiX } from 'react-icons/pi';

import { useBoardCommentCounts } from '../hooks/useBoardComments';

import { CardComments } from './CardComments';

import type { WhiteboardOverlayApi } from '@gruenerator/canvas-editor/whiteboard';
import type { PointerEvent as ReactPointerEvent } from 'react';
import type * as Y from 'yjs';

export interface WhiteboardCommentUser {
  id: string;
  name: string;
  avatarRobotId: number;
}

interface WhiteboardCommentPinsProps {
  overlay: WhiteboardOverlayApi;
  ydoc: Y.Doc;
  boardId: string;
  user: WhiteboardCommentUser;
}

const PIN =
  'pointer-events-auto absolute flex h-6 min-w-6 items-center justify-center gap-0.5 rounded-full border border-[var(--editor-border)] bg-[var(--editor-active-bg)] px-1.5 text-xs font-medium text-[var(--editor-active-fg)] shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--editor-accent)]';
const ACTION =
  'pointer-events-auto inline-flex h-9 items-center gap-2 rounded-lg border border-[var(--editor-border)] bg-[var(--editor-surface)] px-3 text-sm text-[var(--editor-text)] shadow-lg hover:bg-[var(--editor-surface-hover)] focus-visible:outline-2 focus-visible:outline-[var(--editor-accent)]';
const PANEL =
  'pointer-events-auto absolute z-10 flex max-h-[25rem] w-80 max-w-[calc(100%-1rem)] flex-col overflow-y-auto rounded-xl border border-[var(--editor-border)] bg-[var(--editor-surface)] text-[var(--editor-text)] shadow-lg focus-visible:outline-2 focus-visible:outline-[var(--editor-accent)]';

/** The board handles pointer events on its surface for its tools; the overlay's controls are not tool input. */
const keepFromBoard = (event: ReactPointerEvent) => event.stopPropagation();

function elementLabel(info: WhiteboardElementInfo | undefined): string {
  if (!info) return 'Element';
  return info.text ? `${info.kind} „${info.text.slice(0, 40)}“` : info.kind;
}

function commentsLabel(count: number): string {
  return count === 1 ? '1 Kommentar' : `${count} Kommentare`;
}

/** The elements of the document, recomputed when the document changes. */
function useElementIndex(ydoc: Y.Doc): Map<string, WhiteboardElementInfo> {
  const version = useRef(0);
  const subscribe = useCallback(
    (notify: () => void) => {
      const onUpdate = () => {
        version.current += 1;
        notify();
      };
      ydoc.on('update', onUpdate);
      return () => ydoc.off('update', onUpdate);
    },
    [ydoc]
  );
  const current = useSyncExternalStore(
    subscribe,
    () => version.current,
    () => 0
  );
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `current` is the document's change counter
  return useMemo(() => whiteboardElementIndex(ydoc), [ydoc, current]);
}

type OpenThread = { elementId: string; opener: HTMLElement | null };

/**
 * Comments pinned to whiteboard elements (`board_comments.card_id` carries the element id): a pin
 * with the count at the element's top-right corner, the thread in a popover, a "Kommentieren"
 * action for the selected element, and a list for comments whose element is gone.
 */
export function WhiteboardCommentPins({
  overlay,
  ydoc,
  boardId,
  user,
}: WhiteboardCommentPinsProps) {
  const counts = useBoardCommentCounts(boardId).data ?? {};
  const index = useElementIndex(ydoc);
  const [open, setOpen] = useState<OpenThread | null>(null);
  const [listOpen, setListOpen] = useState(false);
  const [listThread, setListThread] = useState<string | null>(null);
  const listButtonRef = useRef<HTMLButtonElement>(null);
  const layerRef = useRef<HTMLDivElement>(null);

  // No elements read yet (no page, not synced): nothing can be called deleted.
  const orphanIds =
    index.size === 0
      ? []
      : Object.keys(counts).filter((id) => (counts[id] ?? 0) > 0 && !index.has(id));
  const selectedId =
    overlay.selectedElementId && index.has(overlay.selectedElementId)
      ? overlay.selectedElementId
      : null;

  const close = useCallback(() => {
    setOpen((current) => {
      // The pin or button that opened it may be gone (element left the screen): fall back to the board.
      if (current?.opener?.isConnected) current.opener.focus();
      else layerRef.current?.closest<HTMLElement>('[role="application"]')?.focus();
      return null;
    });
  }, []);

  const closeList = useCallback(() => {
    setListOpen(false);
    setListThread(null);
    listButtonRef.current?.focus();
  }, []);

  const pins: Array<{ id: string; count: number; x: number; y: number }> = [];
  for (const [id, count] of Object.entries(counts)) {
    if (count < 1 || !index.has(id)) continue;
    const rect = overlay.elementScreenRect(id);
    if (rect) pins.push({ id, count, x: rect.x + rect.width, y: rect.y });
  }

  // An element that is deleted or culled while its thread is open keeps the dialog where it was.
  const [lastRect, setLastRect] = useState<{
    elementId: string;
    x: number;
    y: number;
    width: number;
  } | null>(null);
  const liveRect = open ? overlay.elementScreenRect(open.elementId) : null;
  // Remember the position while the element is visible (state adjusted during render).
  if (
    open &&
    liveRect &&
    (lastRect?.elementId !== open.elementId ||
      lastRect.x !== liveRect.x ||
      lastRect.y !== liveRect.y ||
      lastRect.width !== liveRect.width)
  ) {
    setLastRect({
      elementId: open.elementId,
      x: liveRect.x,
      y: liveRect.y,
      width: liveRect.width,
    });
  }
  const openRect = liveRect ?? (open && lastRect?.elementId === open.elementId ? lastRect : null);
  const openCount = open ? (counts[open.elementId] ?? 0) : 0;

  return (
    <div
      ref={layerRef}
      className="pointer-events-none absolute inset-0 overflow-hidden"
      data-testid="whiteboard-comment-layer"
    >
      {pins.map((pin) => (
        <button
          key={pin.id}
          type="button"
          className={PIN}
          style={{ left: pin.x, top: pin.y, transform: 'translate(-60%, -40%)' }}
          aria-label={`${commentsLabel(pin.count)} zu ${elementLabel(index.get(pin.id))}`}
          aria-haspopup="dialog"
          aria-expanded={open?.elementId === pin.id}
          onPointerDown={keepFromBoard}
          onPointerUp={keepFromBoard}
          onClick={(event) => {
            const opener = event.currentTarget;
            setOpen((current) =>
              current?.elementId === pin.id ? null : { elementId: pin.id, opener }
            );
          }}
        >
          <PiChatCircleText aria-hidden="true" size={14} />
          <span aria-hidden="true">{pin.count}</span>
        </button>
      ))}

      <div className="pointer-events-none absolute right-3 top-3 flex items-start gap-2">
        {selectedId ? (
          <button
            type="button"
            className={ACTION}
            aria-haspopup="dialog"
            onPointerDown={keepFromBoard}
            onPointerUp={keepFromBoard}
            onClick={(event) => setOpen({ elementId: selectedId, opener: event.currentTarget })}
          >
            <PiChatCircleText aria-hidden="true" size={16} />
            Kommentieren
          </button>
        ) : null}
        {orphanIds.length > 0 ? (
          <div className="relative">
            <button
              ref={listButtonRef}
              type="button"
              className={ACTION}
              aria-haspopup="dialog"
              aria-expanded={listOpen}
              onPointerDown={keepFromBoard}
              onPointerUp={keepFromBoard}
              onClick={() => (listOpen ? closeList() : setListOpen(true))}
            >
              <PiChatsCircle aria-hidden="true" size={16} />
              Kommentare zu gelöschten Elementen ({orphanIds.length})
            </button>
            {listOpen ? (
              // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- Escape closes the dialog; pointer handlers only keep input from the board
              <div
                role="dialog"
                aria-label="Kommentare zu gelöschten Elementen"
                tabIndex={-1}
                className={`${PANEL} right-0 top-11`}
                ref={(node) => node?.focus()}
                onPointerDown={keepFromBoard}
                onPointerUp={keepFromBoard}
                onPointerMove={keepFromBoard}
                onKeyDown={(event) => {
                  if (event.key === 'Escape') {
                    event.stopPropagation();
                    closeList();
                  }
                }}
              >
                {listThread ? (
                  <>
                    <button
                      type="button"
                      className={`${ACTION} m-2 self-start shadow-none`}
                      onClick={() => setListThread(null)}
                    >
                      <PiArrowLeft aria-hidden="true" size={16} />
                      Zurück zur Liste
                    </button>
                    <CardComments
                      cardId={listThread}
                      currentUserId={user.id}
                      currentUserName={user.name}
                      currentUserAvatarRobotId={user.avatarRobotId}
                    />
                  </>
                ) : (
                  <ul className="m-0 list-none p-1">
                    {orphanIds.map((id, position) => (
                      <li key={id}>
                        <button
                          type="button"
                          className="flex w-full items-center justify-between gap-3 rounded-md px-3 py-2 text-left text-sm text-[var(--editor-text)] hover:bg-[var(--editor-surface-hover)] focus-visible:outline-2 focus-visible:outline-[var(--editor-accent)]"
                          onClick={() => setListThread(id)}
                        >
                          <span>Gelöschtes Element {position + 1}</span>
                          <span>{commentsLabel(counts[id] ?? 0)}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ) : null}
          </div>
        ) : null}
      </div>

      {open && openRect ? (
        // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- Escape closes the dialog; pointer handlers only keep input from the board
        <div
          role="dialog"
          aria-label={`Kommentare zu ${elementLabel(index.get(open.elementId))}`}
          tabIndex={-1}
          className={PANEL}
          style={{
            left: `clamp(0.5rem, ${openRect.x + openRect.width + 8}px, calc(100% - 20.5rem))`,
            top: `clamp(0.5rem, ${openRect.y}px, calc(100% - 26rem))`,
          }}
          ref={(node) => node?.focus()}
          onPointerDown={keepFromBoard}
          onPointerUp={keepFromBoard}
          onPointerMove={keepFromBoard}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.stopPropagation();
              close();
            }
          }}
        >
          <div className="flex items-center justify-between gap-2 px-3 pt-2">
            <span className="text-sm font-medium">
              {openCount === 0 ? 'Noch keine Kommentare' : commentsLabel(openCount)}
            </span>
            <button
              type="button"
              className="inline-flex size-8 items-center justify-center rounded-lg text-[var(--editor-text)] hover:bg-[var(--editor-surface-hover)] focus-visible:outline-2 focus-visible:outline-[var(--editor-accent)]"
              aria-label="Kommentare schließen"
              onClick={close}
            >
              <PiX aria-hidden="true" size={16} />
            </button>
          </div>
          <CardComments
            cardId={open.elementId}
            currentUserId={user.id}
            currentUserName={user.name}
            currentUserAvatarRobotId={user.avatarRobotId}
          />
        </div>
      ) : null}
    </div>
  );
}
