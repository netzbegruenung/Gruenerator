import '../canvasHost';
import { readPages } from '@ggraphic/editor/collab';
import { EDITOR_KEY_SHIELD_ATTRIBUTE, type PageOverlayApi } from '@ggraphic/editor/shell';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import { PiArrowLeft, PiChatCircleText, PiChatsCircle, PiX } from 'react-icons/pi';
import { useSearchParams } from 'react-router-dom';

import { CardComments } from '../../boards/components/CardComments';
import { useBoardCommentCounts } from '../../boards/hooks/useBoardComments';
import { useBoardCommentSignal } from '../../boards/hooks/useBoardCommentSignal';

import type * as Y from 'yjs';

/**
 * Comments on the elements of a design. They live in `board_comments` like a whiteboard's; the
 * `card_id` is `<Seiten-Id>:<Element-Id>`, because a duplicated page keeps its elements' ids.
 */
const anchorOf = (pageId: string, elementId: string) => `${pageId}:${elementId}`;

interface CanvasCommentUser {
  id: string;
  name: string;
  avatarRobotId: number;
}

interface PageElements {
  pageNumber: number;
  labels: ReadonlyMap<string, string>;
}

interface CanvasCommentsApi {
  ydoc: Y.Doc | null;
  user: CanvasCommentUser;
  /** False until the counts are there: loading, or no comments on this design (a Vorlage's snapshot). */
  available: boolean;
  counts: Readonly<Record<string, number>>;
  panelOpen: boolean;
  /** The element whose thread is open; null while the panel shows the list. */
  openAnchor: string | null;
  openList: (opener: HTMLElement | null) => void;
  openThread: (anchor: string, opener: HTMLElement | null) => void;
  close: () => void;
  toggleRef: RefObject<HTMLButtonElement | null>;
  /** What each drawn page reports: the names of its elements by anchor. */
  pages: ReadonlyMap<string, PageElements>;
  reportPage: (pageId: string, page: PageElements | null) => void;
}

const CanvasCommentsContext = createContext<CanvasCommentsApi | null>(null);

function useCanvasComments(): CanvasCommentsApi {
  const api = useContext(CanvasCommentsContext);
  if (!api) throw new Error('useCanvasComments needs a CanvasCommentsProvider');
  return api;
}

const NO_COUNTS: Readonly<Record<string, number>> = {};

const commentsLabel = (count: number) => (count === 1 ? '1 Kommentar' : `${count} Kommentare`);

const samePage = (a: PageElements | undefined, b: PageElements) =>
  a?.pageNumber === b.pageNumber &&
  a.labels.size === b.labels.size &&
  [...b.labels].every(([anchor, label]) => a.labels.get(anchor) === label);

export function CanvasCommentsProvider({
  canvasId,
  ydoc,
  user,
  children,
}: {
  canvasId: string;
  ydoc: Y.Doc | null;
  user: CanvasCommentUser;
  children: ReactNode;
}) {
  const countsQuery = useBoardCommentCounts(canvasId);
  const available = countsQuery.data !== undefined;
  const counts = countsQuery.data ?? NO_COUNTS;
  useBoardCommentSignal(ydoc, canvasId);

  // A notification links to the thread (`?element=…&comment=…`), also into an open design.
  const [searchParams, setSearchParams] = useSearchParams();
  const linkedAnchor = searchParams.get('element');
  const [panelOpen, setPanelOpen] = useState(linkedAnchor !== null);
  const [openAnchor, setOpenAnchor] = useState<string | null>(linkedAnchor);
  const [seenLink, setSeenLink] = useState(linkedAnchor);
  if (linkedAnchor !== seenLink) {
    setSeenLink(linkedAnchor);
    if (linkedAnchor) {
      setPanelOpen(true);
      setOpenAnchor(linkedAnchor);
    }
  }
  useEffect(() => {
    if (!linkedAnchor) return;
    setSearchParams(
      (params) => {
        params.delete('element');
        params.delete('comment');
        return params;
      },
      { replace: true }
    );
  }, [linkedAnchor, setSearchParams]);

  const toggleRef = useRef<HTMLButtonElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const openList = useCallback((opener: HTMLElement | null) => {
    if (opener) openerRef.current = opener;
    setPanelOpen(true);
    setOpenAnchor(null);
  }, []);
  const openThread = useCallback((anchor: string, opener: HTMLElement | null) => {
    if (opener) openerRef.current = opener;
    setPanelOpen(true);
    setOpenAnchor(anchor);
  }, []);
  const close = useCallback(() => {
    setPanelOpen(false);
    setOpenAnchor(null);
    // The buttons over the elements go with the panel; a pin stays.
    requestAnimationFrame(() => {
      const opener = openerRef.current;
      (opener?.isConnected ? opener : toggleRef.current)?.focus();
      openerRef.current = null;
    });
  }, []);

  const [pages, setPages] = useState<ReadonlyMap<string, PageElements>>(() => new Map());
  const reportPage = useCallback((pageId: string, page: PageElements | null) => {
    setPages((prev) => {
      if (page ? samePage(prev.get(pageId), page) : !prev.has(pageId)) return prev;
      const next = new Map(prev);
      if (page) next.set(pageId, page);
      else next.delete(pageId);
      return next;
    });
  }, []);

  const api = useMemo(
    () => ({
      ydoc,
      user,
      available,
      counts,
      panelOpen,
      openAnchor,
      openList,
      openThread,
      close,
      toggleRef,
      pages,
      reportPage,
    }),
    [
      ydoc,
      user,
      available,
      counts,
      panelOpen,
      openAnchor,
      openList,
      openThread,
      close,
      pages,
      reportPage,
    ]
  );
  return <CanvasCommentsContext.Provider value={api}>{children}</CanvasCommentsContext.Provider>;
}

/** Opens and closes the comments; `floating` where the bar has no room for it (phone, app). */
export function CanvasCommentsToggle({ floating = false }: { floating?: boolean }) {
  const { available, counts, panelOpen, openList, close, toggleRef } = useCanvasComments();
  const total = Object.values(counts).reduce((sum, count) => sum + count, 0);
  if (!available || (floating && panelOpen)) return null;
  return (
    <button
      ref={toggleRef}
      type="button"
      aria-label={total > 0 ? `Kommentare (${total})` : 'Kommentare'}
      title="Kommentare"
      aria-expanded={panelOpen}
      onClick={() => (panelOpen ? close() : openList(toggleRef.current))}
      // contrast-ok: icon on the editor menubar gradient, white on its darkest stop (#00553B) is 9:1
      className={
        floating
          ? 'absolute bottom-36 right-3 z-20 flex h-11 min-w-11 items-center justify-center gap-1 rounded-full border border-[var(--editor-border)] bg-[var(--editor-surface)] px-3 text-[var(--editor-text)] shadow-lg'
          : 'flex h-[34px] min-w-[34px] cursor-pointer items-center justify-center gap-1 rounded-[10px] border-none bg-transparent px-1.5 text-white transition-colors duration-200 hover:bg-white/15 aria-expanded:bg-white/20'
      }
    >
      <PiChatsCircle size={20} aria-hidden="true" />
      {total > 0 && (
        <span aria-hidden="true" className="text-xs font-semibold tabular-nums">
          {total}
        </span>
      )}
    </button>
  );
}

// Inverted against the editor's surface, with a rim: it has to show on any picture.
const PIN =
  'pointer-events-auto absolute flex h-6 min-w-6 cursor-pointer items-center justify-center gap-0.5 rounded-full border border-[var(--editor-surface)] bg-[var(--editor-text)] px-1.5 text-xs font-medium text-[var(--editor-surface)] shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--editor-accent)]';

/** Keeps a pin inside its page; the margin is in screen px, because the pin does not zoom either. */
const pinPlace = (at: number, margin: number) => {
  const inset = `${margin}px * var(--page-overlay-unscale, 1)`;
  return `clamp(${inset}, ${at}px, 100% - ${inset})`;
};

/** Pass as the editor's `renderPageOverlay`; reads everything else from the provider. */
export const renderCanvasComments = (page: PageOverlayApi) => <CanvasPageComments page={page} />;

/** Pins on the commented elements of one page and, while picking, a button over each element. */
function CanvasPageComments({ page }: { page: PageOverlayApi }) {
  const { counts, panelOpen, openAnchor, openThread, reportPage } = useCanvasComments();
  const { pageId, pageNumber, elements } = page;

  useEffect(() => {
    // Not measured yet: an empty page would make every comment on it look orphaned.
    if (elements.length === 0) return;
    reportPage(pageId, {
      pageNumber,
      labels: new Map(elements.map((el) => [anchorOf(pageId, el.id), el.label])),
    });
  }, [pageId, pageNumber, elements, reportPage]);
  useEffect(() => () => reportPage(pageId, null), [pageId, reportPage]);

  // A thread opened from the list or a link can be on a page out of sight.
  const openPinRef = useRef<HTMLButtonElement>(null);
  const showsOpen =
    openAnchor !== null && elements.some((el) => el.rect && anchorOf(pageId, el.id) === openAnchor);
  useEffect(() => {
    if (showsOpen) openPinRef.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [showsOpen, openAnchor]);

  const picking = panelOpen && openAnchor === null;
  const drawn = elements.flatMap((el) =>
    el.rect
      ? [{ anchor: anchorOf(pageId, el.id), label: el.label, rect: el.rect, layer: el.layer }]
      : []
  );
  const onTop = Math.max(0, ...drawn.map((el) => el.layer)) + 1;

  return (
    <div className="absolute inset-0 overflow-hidden">
      {picking &&
        drawn.map(({ anchor, label, rect, layer }) => (
          <button
            key={anchor}
            type="button"
            aria-label={`Kommentieren: ${label}`}
            onClick={(event) => openThread(anchor, event.currentTarget)}
            className="pointer-events-auto absolute cursor-pointer rounded-sm border-none bg-transparent p-0 outline-offset-0 hover:bg-[var(--editor-accent)]/15 hover:outline-2 hover:outline-[var(--editor-accent)] focus-visible:bg-[var(--editor-accent)]/15 focus-visible:outline-2 focus-visible:outline-[var(--editor-accent)]"
            style={{
              left: rect.x,
              top: rect.y,
              width: rect.width,
              height: rect.height,
              zIndex: layer,
            }}
          />
        ))}
      {drawn.map(({ anchor, label, rect }) => {
        const count = counts[anchor] ?? 0;
        const isOpen = anchor === openAnchor;
        if (count === 0 && !isOpen) return null;
        return (
          <button
            key={`pin-${anchor}`}
            ref={isOpen ? openPinRef : null}
            type="button"
            aria-label={`${count === 0 ? 'Neuer Kommentar' : commentsLabel(count)} zu ${label}`}
            aria-expanded={isOpen}
            onClick={(event) => openThread(anchor, event.currentTarget)}
            className={`${PIN} ${isOpen ? 'outline-2 outline-offset-2 outline-[var(--editor-accent)]' : ''}`}
            style={{
              left: pinPlace(rect.x + rect.width, 22),
              top: pinPlace(rect.y, 14),
              transform: 'translate(-50%, -50%) scale(var(--page-overlay-unscale, 1))',
              zIndex: onTop,
            }}
          >
            <PiChatCircleText aria-hidden="true" size={14} />
            {count > 0 && <span aria-hidden="true">{count}</span>}
          </button>
        );
      })}
    </div>
  );
}

const PANEL_BUTTON =
  'inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border-none bg-transparent text-[var(--editor-text)] hover:bg-[var(--editor-surface-hover)] focus-visible:outline-2 focus-visible:outline-[var(--editor-accent)]';

interface ThreadEntry {
  anchor: string;
  label: string;
  count: number;
}

function ThreadList({ entries }: { entries: readonly ThreadEntry[] }) {
  const { openThread } = useCanvasComments();
  return (
    <ul className="m-0 list-none p-1">
      {entries.map(({ anchor, label, count }) => (
        <li key={anchor}>
          <button
            type="button"
            className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-md border-none bg-transparent px-3 py-2 text-left text-sm text-[var(--editor-text)] hover:bg-[var(--editor-surface-hover)] focus-visible:outline-2 focus-visible:outline-[var(--editor-accent)]"
            onClick={() => openThread(anchor, null)}
          >
            <span className="min-w-0 truncate">{label}</span>
            <span className="shrink-0">{commentsLabel(count)}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/**
 * The comments beside the design: a list to start from, or one element's thread. Not over the
 * element: the page area clips and scales whatever is drawn in it.
 */
export function CanvasCommentsPanel() {
  const { ydoc, user, available, counts, panelOpen, openAnchor, openList, close, pages } =
    useCanvasComments();
  const panelRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (panelOpen) panelRef.current?.focus();
  }, [panelOpen, openAnchor, available]);

  if (!panelOpen || !available) return null;

  const labels = new Map<string, string>();
  const byPage = [...pages.values()].sort((a, b) => a.pageNumber - b.pageNumber);
  for (const { pageNumber, labels: onPage } of byPage) {
    for (const [anchor, label] of onPage) {
      labels.set(anchor, byPage.length > 1 ? `Seite ${pageNumber}: ${label}` : label);
    }
  }
  // Only a page that has reported can say an element is gone; one still loading cannot.
  const loading = (ydoc ? readPages(ydoc) : []).filter((page) => !pages.has(page.id));
  const isGone = (anchor: string) =>
    pages.size > 0 &&
    !labels.has(anchor) &&
    !loading.some((page) => anchor.startsWith(anchorOf(page.id, '')));

  const commented = Object.entries(counts).filter(([, count]) => count > 0);
  const present = [...labels]
    .filter(([anchor]) => (counts[anchor] ?? 0) > 0)
    .map(([anchor, label]) => ({ anchor, label, count: counts[anchor] ?? 0 }));
  const gone = commented
    .filter(([anchor]) => isGone(anchor))
    .map(([anchor, count], i) => ({ anchor, count, label: `Gelöschtes Element ${i + 1}` }));

  const threadLabel =
    openAnchor === null
      ? null
      : (labels.get(openAnchor) ?? (isGone(openAnchor) ? 'Gelöschtes Element' : 'Element'));

  return (
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- Escape closes the dialog
    <div
      ref={panelRef}
      role="dialog"
      aria-label={threadLabel === null ? 'Kommentare' : `Kommentare zu ${threadLabel}`}
      tabIndex={-1}
      {...{ [EDITOR_KEY_SHIELD_ATTRIBUTE]: '' }}
      className="absolute bottom-3 right-3 z-20 flex max-h-[min(32rem,60%)] w-80 max-w-[calc(100%-1.5rem)] flex-col rounded-xl border border-[var(--editor-border)] bg-[var(--editor-surface)] text-[var(--editor-text)] shadow-lg focus-visible:outline-2 focus-visible:outline-[var(--editor-accent)] canvas-mobile:bottom-auto canvas-mobile:top-[calc(var(--editor-topbar-height)+0.75rem)] canvas-mobile:max-h-[calc(100%-var(--editor-topbar-height)-6rem)]"
      // The editor listens on the window: Entf on a button in here would delete the selected element.
      onKeyDown={(event) => {
        event.stopPropagation();
        // The mention list takes its own Escape first.
        if (event.key === 'Escape' && !event.defaultPrevented) close();
      }}
    >
      <div className="flex items-center gap-1 border-b border-[var(--editor-border)] px-2 py-1.5">
        {threadLabel !== null && (
          <button
            type="button"
            className={PANEL_BUTTON}
            aria-label="Alle Kommentare"
            title="Alle Kommentare"
            onClick={() => openList(null)}
          >
            <PiArrowLeft aria-hidden="true" size={16} />
          </button>
        )}
        <span className="min-w-0 flex-1 truncate px-1 text-sm font-medium">
          {threadLabel ?? 'Kommentare'}
        </span>
        <button
          type="button"
          className={PANEL_BUTTON}
          aria-label="Kommentare schließen"
          onClick={close}
        >
          <PiX aria-hidden="true" size={16} />
        </button>
      </div>
      <div className="min-h-0 overflow-y-auto">
        {openAnchor !== null ? (
          <CardComments
            key={openAnchor}
            cardId={openAnchor}
            currentUserId={user.id}
            currentUserName={user.name}
            currentUserAvatarRobotId={user.avatarRobotId}
          />
        ) : (
          <>
            <p className="m-0 px-4 py-3 text-sm">
              Wähle ein Element im Design aus, um es zu kommentieren.
            </p>
            {present.length > 0 && <ThreadList entries={present} />}
            {gone.length > 0 && (
              <>
                <h3 className="m-0 px-4 pb-1 pt-3 text-sm font-medium">
                  Kommentare zu gelöschten Elementen
                </h3>
                <ThreadList entries={gone} />
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}
