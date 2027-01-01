import {
  closestCenter,
  DndContext,
  type DragEndEvent,
  KeyboardSensor,
  PointerSensor,
  type UniqueIdentifier,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import { restrictToParentElement, restrictToVerticalAxis } from '@dnd-kit/modifiers';
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS as DndCSS } from '@dnd-kit/utilities';
import {
  SITE_BLOCKS_MAX,
  SITE_PAGE_TITLE_MAX,
  SITE_PAGES_MAX,
  siteBlockSpec,
  sitePageSlugProblem,
  type SiteBlock,
  type SitePage,
  type SitePageTemplateId,
} from '@gruenerator/contracts';
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Input,
  cn,
} from '@gruenerator/ui';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import {
  FiArrowDown,
  FiArrowUp,
  FiCopy,
  FiEdit2,
  FiEye,
  FiEyeOff,
  FiFile,
  FiFileText,
  FiGlobe,
  FiHome,
  FiMoreHorizontal,
  FiPlus,
  FiTrash2,
} from 'react-icons/fi';
import { MdDragIndicator } from 'react-icons/md';

import { Field } from '../../components/editor/common/Field';
import { useDraft, useDraftActions } from '../../draft/SiteDraftContext';
import { useFieldRegistry } from '../../hooks/useFieldRegistry';
import { pageIdOf, useEditorStore } from '../../stores/editorStore';
import { SITE_BLOCK_UI } from '../blockUi';
import { ConfirmAlert } from '../publish/DeleteSiteDialog';
import { useCurrentPage } from '../useCurrentPage';

import { blockLabels } from './blockLabels';

/**
 * A row action. An unavailable action stays focusable (`aria-disabled`) instead of `disabled`:
 * a move button at the end of the list would otherwise lose focus right after the move that
 * took it there. `reason` says why it is unavailable.
 */
function RowButton({
  label,
  onClick,
  unavailable,
  reason,
  children,
}: {
  label: string;
  onClick: () => void;
  unavailable?: boolean;
  reason?: string;
  children: ReactNode;
}) {
  const reasonId = useId();
  const showReason = unavailable === true && reason !== undefined;
  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label={label}
        title={showReason ? `${label}: ${reason}` : label}
        aria-disabled={unavailable || undefined}
        aria-describedby={showReason ? reasonId : undefined}
        className="aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
        onClick={() => {
          if (!unavailable) onClick();
        }}
      >
        {children}
      </Button>
      {showReason && (
        <span id={reasonId} className="sr-only">
          {reason}
        </span>
      )}
    </>
  );
}

interface BlockRowProps {
  block: SiteBlock;
  index: number;
  blocks: readonly SiteBlock[];
  label: string;
  selected: boolean;
  onSelect: (blockId: string) => void;
  onDelete: (index: number) => void;
}

/**
 * One row of the outline. The drag attributes sit on the grip, not on the row: dnd-kit gives
 * them `role="button"`, and on the row they would wrap the other buttons. The profile on top
 * has no grip and no actions.
 */
function BlockRow({ block, index, blocks, label, selected, onSelect, onDelete }: BlockRowProps) {
  const actions = useDraftActions();
  const ui = SITE_BLOCK_UI[block.type];
  const Icon = ui.icon;
  const spec = siteBlockSpec(block.type);
  const hidden = block.hidden === true;
  const full = blocks.length >= SITE_BLOCKS_MAX;
  const atTypeMax =
    spec.max !== null && blocks.filter((b) => b.type === block.type).length >= spec.max;
  const cannotMoveUp = blocks[index - 1]?.type === 'hero' || index === 0;
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: block.id,
    disabled: spec.pinned,
    attributes: { roleDescription: 'sortierbarer Baustein' },
  });
  return (
    <li
      ref={setNodeRef}
      style={{ transform: DndCSS.Transform.toString(transform), transition }}
      className={cn(
        'flex min-h-[52px] items-center gap-1 rounded-lg border bg-[var(--editor-surface)] px-2 py-1',
        selected
          ? 'border-[var(--editor-accent)] bg-[var(--editor-active-bg)]'
          : 'border-[var(--editor-border)]',
        isDragging && 'relative z-10 shadow-lg'
      )}
    >
      {!spec.pinned && (
        <button
          ref={setActivatorNodeRef}
          type="button"
          {...attributes}
          {...listeners}
          aria-label={`${label} verschieben, Position ${index + 1} von ${blocks.length}`}
          title="Ziehen zum Verschieben"
          data-drag-handle
          className="flex size-7 shrink-0 cursor-grab touch-none items-center justify-center rounded-md border-none bg-transparent text-[var(--editor-text-muted)] hover:bg-[var(--editor-surface-hover)] active:cursor-grabbing"
        >
          <MdDragIndicator aria-hidden="true" className="size-4" />
        </button>
      )}
      <button
        type="button"
        data-block-row={block.id}
        onClick={() => onSelect(block.id)}
        aria-current={selected ? 'true' : undefined}
        className={cn(
          'flex min-w-0 flex-1 cursor-pointer items-center gap-2 border-none bg-transparent py-1 text-left text-sm font-semibold text-[var(--editor-text)]',
          spec.pinned && 'pl-8',
          hidden && 'text-[var(--editor-text-muted)]'
        )}
      >
        <Icon aria-hidden="true" className="size-4 shrink-0" />
        <span className="truncate">{label}</span>
        {/* The crossed-out eye and the muted name show it; the word would crowd the name out. */}
        {hidden && <span className="sr-only">Ausgeblendet</span>}
      </button>
      {spec.pinned ? (
        <span className="shrink-0 pr-2 text-sm text-[var(--editor-text-muted)]">immer oben</span>
      ) : (
        <div className="flex shrink-0 items-center">
          <RowButton
            label={hidden ? `Einblenden: ${label}` : `Ausblenden: ${label}`}
            onClick={() => actions.setBlockHidden(block.id, !hidden)}
          >
            {hidden ? <FiEyeOff /> : <FiEye />}
          </RowButton>
          <DropdownMenu modal={false}>
            <DropdownMenuTrigger asChild>
              <Button type="button" variant="ghost" size="icon-sm" aria-label={`Mehr zu: ${label}`}>
                <FiMoreHorizontal aria-hidden="true" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="z-[1030]">
              <DropdownMenuItem
                disabled={cannotMoveUp}
                onSelect={() => actions.moveBlock(block.id, index - 1)}
              >
                <FiArrowUp aria-hidden="true" />
                Nach oben
              </DropdownMenuItem>
              <DropdownMenuItem
                disabled={index === blocks.length - 1}
                onSelect={() => actions.moveBlock(block.id, index + 1)}
              >
                <FiArrowDown aria-hidden="true" />
                Nach unten
              </DropdownMenuItem>
              <DropdownMenuItem
                disabled={full || atTypeMax}
                title={
                  atTypeMax
                    ? 'Gibt es nur einmal pro Seite'
                    : full
                      ? `Die Seite hat schon ${SITE_BLOCKS_MAX} Bausteine`
                      : undefined
                }
                onSelect={() => {
                  const id = actions.duplicateBlock(block.id);
                  if (id) onSelect(id);
                }}
              >
                <FiCopy aria-hidden="true" />
                Duplizieren
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" onSelect={() => onDelete(index)}>
                <FiTrash2 aria-hidden="true" />
                Baustein löschen
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      )}
    </li>
  );
}

/**
 * The current page's blocks in order: select one, move it (drag the grip, the keyboard on the
 * grip or the arrows), hide it, duplicate it or delete it.
 */
export function BlockOutline({
  page,
  selectedBlockId,
  onSelectBlock,
}: {
  page: SitePage;
  selectedBlockId: string | null;
  onSelectBlock: (blockId: string) => void;
}) {
  const blocks = page.blocks;
  const actions = useDraftActions();
  const labels = blockLabels(blocks);
  const listRef = useRef<HTMLOListElement>(null);
  // Where focus goes once a deleted row is gone: the next row, else the previous, else the list.
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const [pendingDelete, setPendingDelete] = useState<string | null>(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );
  // The profile is pinned on top: it takes no part in sorting.
  const sortableIds = blocks.filter((b) => !siteBlockSpec(b.type).pinned).map((b) => b.id);
  const nameOf = (id: UniqueIdentifier) => labels.get(String(id)) ?? 'Baustein';
  const positionOf = (id: UniqueIdentifier) => blocks.findIndex((b) => b.id === id) + 1;

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const to = blocks.findIndex((b) => b.id === over.id);
    if (to !== -1) actions.moveBlock(String(active.id), to);
  };

  const askDelete = (index: number) => {
    const block = blocks[index];
    if (!block) return;
    const neighbour = blocks[index + 1] ?? blocks[index - 1];
    returnFocusRef.current =
      (neighbour &&
        listRef.current?.querySelector<HTMLElement>(
          `[data-block-row="${CSS.escape(neighbour.id)}"]`
        )) ||
      listRef.current;
    setPendingDelete(block.id);
  };

  return (
    <div className="flex flex-col gap-3">
      <p className="m-0 text-sm text-[var(--editor-text-secondary)]">
        {blocks[0]?.type === 'hero'
          ? 'Ziehe die Bausteine in die Reihenfolge, die du willst. Das Profil steht immer oben.'
          : 'Ziehe die Bausteine in die Reihenfolge, die du willst.'}
      </p>
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        modifiers={[restrictToVerticalAxis, restrictToParentElement]}
        onDragEnd={onDragEnd}
        accessibility={{
          screenReaderInstructions: {
            draggable:
              'Leertaste zum Aufnehmen, Pfeiltasten zum Verschieben, Leertaste zum Ablegen, Escape zum Abbrechen.',
          },
          announcements: {
            onDragStart: ({ active }) =>
              `${nameOf(active.id)} aufgenommen, Position ${positionOf(active.id)} von ${blocks.length}.`,
            onDragOver: ({ active, over }) =>
              over
                ? `${nameOf(active.id)} über Position ${positionOf(over.id)} von ${blocks.length}.`
                : `${nameOf(active.id)} ist außerhalb der Liste.`,
            onDragEnd: ({ active, over }) =>
              over
                ? `${nameOf(active.id)} abgelegt an Position ${positionOf(over.id)} von ${blocks.length}.`
                : `${nameOf(active.id)} abgelegt.`,
            onDragCancel: ({ active }) =>
              `Verschieben abgebrochen, ${nameOf(active.id)} bleibt an seinem Platz.`,
          },
        }}
      >
        <SortableContext items={sortableIds} strategy={verticalListSortingStrategy}>
          <ol
            ref={listRef}
            aria-label="Bausteine der Seite"
            className="m-0 flex list-none flex-col gap-1 p-0"
          >
            {blocks.map((block, index) => (
              <BlockRow
                key={block.id}
                block={block}
                index={index}
                blocks={blocks}
                label={labels.get(block.id) ?? SITE_BLOCK_UI[block.type].label}
                selected={selectedBlockId === block.id}
                onSelect={onSelectBlock}
                onDelete={askDelete}
              />
            ))}
          </ol>
        </SortableContext>
      </DndContext>
      <ConfirmAlert
        open={pendingDelete !== null}
        onOpenChange={(open) => {
          if (!open) setPendingDelete(null);
        }}
        title={`${labels.get(pendingDelete ?? '') ?? 'Baustein'} löschen?`}
        description="Der Baustein und sein Inhalt verschwinden von der Seite."
        confirmLabel="Löschen"
        returnFocusRef={returnFocusRef}
        onConfirm={() => {
          if (pendingDelete) actions.removeBlock(pendingDelete);
          setPendingDelete(null);
        }}
      />
    </div>
  );
}

const TEMPLATE_UI: Record<SitePageTemplateId, { label: string; description: string }> = {
  leer: { label: 'Leere Seite', description: 'Ein Textabschnitt' },
  'ueber-mich': { label: 'Über mich', description: 'Vorstellung, Erfolge, Zitat' },
  themen: { label: 'Themen', description: 'Themenkarten und Fragen' },
  mitmachen: { label: 'Mitmachen', description: 'Aufruf, Aktionen, Kontakt' },
};

const pageName = (page: SitePage): string => page.title.trim() || 'Ohne Titel';

const NAV_ROW =
  'flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-lg border-none px-3 text-left text-[15px] text-[var(--editor-text)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary-600';
const navRowClass = (current: boolean) =>
  cn(
    NAV_ROW,
    current
      ? 'bg-[var(--editor-active-bg)] font-semibold'
      : 'bg-transparent hover:bg-[var(--editor-surface-hover)]'
  );

/** What can be done with a further page, behind „⋯“ in its row. */
function PageActions({
  page,
  index,
  count,
  onRename,
  onDelete,
}: {
  page: SitePage;
  index: number;
  count: number;
  onRename: () => void;
  onDelete: () => void;
}) {
  const { updatePage, movePage } = useDraftActions();
  const hidden = page.hidden === true;
  const renaming = useRef(false);
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          className="size-11 shrink-0"
          aria-label={`Seite „${pageName(page)}“: Aktionen`}
        >
          <FiMoreHorizontal aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        className="z-[1030]"
        onCloseAutoFocus={(event) => {
          if (!renaming.current) return;
          // Straight to typing the new name instead of back to „⋯“.
          renaming.current = false;
          const field = document.getElementById(`${page.id}-title`);
          if (!(field instanceof HTMLInputElement)) return;
          event.preventDefault();
          field.focus();
          field.select();
        }}
      >
        <DropdownMenuItem
          onSelect={() => {
            renaming.current = true;
            onRename();
          }}
        >
          <FiEdit2 aria-hidden="true" />
          Umbenennen
        </DropdownMenuItem>
        <DropdownMenuItem disabled={index <= 1} onSelect={() => movePage(page.id, index - 1)}>
          <FiArrowUp aria-hidden="true" />
          Nach oben
        </DropdownMenuItem>
        <DropdownMenuItem
          disabled={index === count - 1}
          onSelect={() => movePage(page.id, index + 1)}
        >
          <FiArrowDown aria-hidden="true" />
          Nach unten
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => updatePage(page.id, { hidden: !hidden })}>
          {hidden ? <FiEye aria-hidden="true" /> : <FiEyeOff aria-hidden="true" />}
          {hidden ? 'Einblenden' : 'Ausblenden'}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" onSelect={onDelete}>
          <FiTrash2 aria-hidden="true" />
          Löschen
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** "Startseite" and the further pages: switch between them, and per further page its actions. */
function PageList({
  currentId,
  handle,
  editable,
  editingId,
  onEdit,
  onOpen,
}: {
  currentId: string | null;
  handle: string;
  /** The further pages can be renamed, moved, hidden and deleted. */
  editable: boolean;
  /** The page whose name and path are open. */
  editingId: string | null;
  onEdit: (pageId: string | null) => void;
  onOpen: () => void;
}) {
  const pages = useDraft((d) => d.pages);
  const { removePage } = useDraftActions();
  const setPage = useEditorStore((s) => s.setPage);
  const [deleting, setDeleting] = useState<string | null>(null);
  const homeRef = useRef<HTMLButtonElement>(null);
  return (
    <>
      <ol aria-label="Seiten der Website" className="m-0 flex list-none flex-col gap-0.5 p-0">
        {pages.map((entry, index) => {
          const current = entry.id === currentId;
          const Icon = index === 0 ? FiHome : FiFile;
          return (
            <li key={entry.id}>
              <div className="flex items-center">
                <button
                  ref={index === 0 ? homeRef : undefined}
                  type="button"
                  aria-current={current ? 'page' : undefined}
                  onClick={() => {
                    setPage(index === 0 ? null : entry.id);
                    onOpen();
                  }}
                  className={cn(navRowClass(current), 'min-w-0 flex-1')}
                >
                  <Icon aria-hidden="true" className="size-4 shrink-0" />
                  <span className="min-w-0 flex-1 truncate">
                    {index === 0 ? 'Startseite' : pageName(entry)}
                  </span>
                  {entry.hidden === true && (
                    <span className="shrink-0 text-xs font-normal text-[var(--editor-text-secondary)]">
                      Ausgeblendet
                    </span>
                  )}
                </button>
                {editable && index > 0 && (
                  <PageActions
                    page={entry}
                    index={index}
                    count={pages.length}
                    onRename={() => onEdit(entry.id)}
                    onDelete={() => setDeleting(entry.id)}
                  />
                )}
              </div>
              {editable && index > 0 && editingId === entry.id && (
                <PageNameFields page={entry} handle={handle} onDone={() => onEdit(null)} />
              )}
            </li>
          );
        })}
      </ol>
      <ConfirmAlert
        open={deleting !== null}
        onOpenChange={(open) => {
          if (!open) setDeleting(null);
        }}
        title="Unterseite löschen?"
        description="Ihre Bausteine werden mit gelöscht."
        confirmLabel="Löschen"
        returnFocusRef={homeRef}
        onConfirm={() => {
          if (deleting === null) return;
          removePage(deleting);
          if (useEditorStore.getState().pageId === deleting) setPage(null);
          setDeleting(null);
        }}
      />
    </>
  );
}

/** Adds a further page from a template, behind the current one, and shows it. */
function AddPage({ page, onAdded }: { page: SitePage; onAdded: (pageId: string) => void }) {
  const pages = useDraft((d) => d.pages);
  const { addPage } = useDraftActions();
  const setPage = useEditorStore((s) => s.setPage);
  const [choosing, setChoosing] = useState(false);
  const full = pages.length >= SITE_PAGES_MAX;
  const hintId = useId();
  const currentIndex = pages.findIndex((entry) => entry.id === page.id);

  return (
    <div className="flex flex-col gap-2">
      <Button
        type="button"
        variant="ghost"
        size="sm"
        aria-expanded={choosing}
        aria-describedby={full ? hintId : undefined}
        disabled={full}
        onClick={() => setChoosing((open) => !open)}
        className="h-11 justify-start gap-3 rounded-lg px-3 text-[15px] font-semibold text-primary-600 has-[>svg]:px-3 dark:text-primary-300"
      >
        <FiPlus aria-hidden="true" />
        Unterseite hinzufügen
      </Button>
      {full && (
        <p id={hintId} className="m-0 text-xs text-[var(--editor-text-secondary)]">
          Mehr als {SITE_PAGES_MAX} Seiten gehen nicht.
        </p>
      )}
      {choosing && !full && (
        <ul
          aria-label="Vorlage für die Unterseite"
          className="m-0 flex list-none flex-col gap-1 p-0"
        >
          {(Object.keys(TEMPLATE_UI) as SitePageTemplateId[]).map((id) => (
            <li key={id}>
              <button
                type="button"
                onClick={() => {
                  const pageId = addPage(id, { index: currentIndex + 1 });
                  setChoosing(false);
                  if (!pageId) return;
                  setPage(pageId);
                  onAdded(pageId);
                }}
                className="flex w-full cursor-pointer flex-col rounded-lg border border-[var(--editor-border)] bg-[var(--editor-surface)] p-2 text-left hover:bg-[var(--editor-surface-hover)]"
              >
                <span className="text-sm font-semibold text-[var(--editor-text)]">
                  {TEMPLATE_UI[id].label}
                </span>
                <span className="text-xs text-[var(--editor-text-secondary)]">
                  {TEMPLATE_UI[id].description}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** The path field: shows what is typed, writes only a path that is free and well-formed. */
function SlugField({ page, handle }: { page: SitePage; handle: string }) {
  const pages = useDraft((d) => d.pages);
  const { updatePage } = useDraftActions();
  const { registerField, handleFieldFocus, handleFieldBlur } = useFieldRegistry();
  const [value, setValue] = useState(page.slug);
  const focused = useRef(false);
  const problem = sitePageSlugProblem(value, pages, page.id);
  const path = `pages.${page.id}.slug`;
  const errorId = useId();

  // A change from outside (someone else, undo) shows up unless this person is typing.
  useEffect(() => {
    if (!focused.current) setValue(page.slug);
  }, [page.slug]);

  return (
    <Field panel="page" path={path} htmlFor={`${page.id}-slug`} label="Pfad">
      <div className="flex items-center gap-1">
        <span className="shrink-0 text-sm text-[var(--editor-text-secondary)]">/{handle}/</span>
        <Input
          ref={(el) => registerField(path, el)}
          id={`${page.id}-slug`}
          value={value}
          aria-invalid={problem !== null}
          aria-describedby={problem !== null ? errorId : undefined}
          onChange={(e) => {
            const next = e.target.value;
            setValue(next);
            if (sitePageSlugProblem(next, pages, page.id) === null) {
              updatePage(page.id, { slug: next });
            }
          }}
          onFocus={() => {
            focused.current = true;
            handleFieldFocus('page', path);
          }}
          onBlur={() => {
            focused.current = false;
            // An invalid path is not written: back to the one the page has.
            if (problem !== null) setValue(page.slug);
            handleFieldBlur();
          }}
          autoCapitalize="none"
          spellCheck={false}
        />
      </div>
      {problem !== null && (
        <p
          id={errorId}
          role="alert"
          className="m-0 mt-1 text-xs text-[var(--editor-danger,#b42318)]"
        >
          {problem}
        </p>
      )}
    </Field>
  );
}

/** Name and path of a further page, under its row. */
function PageNameFields({
  page,
  handle,
  onDone,
}: {
  page: SitePage;
  handle: string;
  onDone: () => void;
}) {
  const { updatePage } = useDraftActions();
  const { registerField, handleFieldFocus, handleFieldBlur } = useFieldRegistry();
  const titlePath = `pages.${page.id}.title`;

  return (
    <div className="px-3 pt-2 pb-3">
      <Field
        panel="page"
        path={titlePath}
        htmlFor={`${page.id}-title`}
        label="Titel der Unterseite"
      >
        <Input
          ref={(el) => registerField(titlePath, el)}
          id={`${page.id}-title`}
          value={page.title}
          maxLength={SITE_PAGE_TITLE_MAX}
          onChange={(e) => updatePage(page.id, { title: e.target.value })}
          onFocus={() => handleFieldFocus('page', titlePath)}
          onBlur={handleFieldBlur}
          onKeyDown={(e) => {
            if (e.key === 'Enter') onDone();
          }}
        />
      </Field>
      <SlugField key={page.id} page={page} handle={handle} />
      <Button type="button" variant="outline" size="sm" className="min-h-11" onClick={onDone}>
        Fertig
      </Button>
    </div>
  );
}

/**
 * The site name's menu: where to go on this website. The pages (switch, add, and each
 * further page's actions behind „⋯“), the blog and the languages, each only while it is in use.
 */
export function PagesMenu({
  handle,
  multiPage,
  onPage = true,
  onOpenPage,
  onOpenBlog,
  onOpenLanguages,
}: {
  /** The site's address, shown in front of a page's path. */
  handle: string;
  /** More pages are switched on; else the list is only the way back to „Startseite“. */
  multiPage: boolean;
  /** A page is shown; false in the blog workspace. */
  onPage?: boolean;
  /** A page was picked: the menu can close. */
  onOpenPage: () => void;
  /** `null` while the site does without them. */
  onOpenBlog: (() => void) | null;
  onOpenLanguages: (() => void) | null;
}) {
  const page = useCurrentPage();
  // A publish issue may ask for a field of a page: its name and path open for it.
  const asked = useEditorStore((s) =>
    s.focusedField?.panel === 'page' ? pageIdOf(s.focusedField.path) : null
  );
  const [editingId, setEditingId] = useState(asked);
  const [seen, setSeen] = useState(asked);
  if (asked !== seen) {
    setSeen(asked);
    if (asked !== null) setEditingId(asked);
  }
  const editable = multiPage && onPage;
  return (
    <div className="flex flex-col gap-1">
      <PageList
        currentId={onPage ? page.id : null}
        handle={handle}
        editable={editable}
        editingId={editingId}
        onEdit={(pageId) => {
          if (pageId === null && asked !== null) useEditorStore.getState().clearFocus();
          setEditingId(pageId);
        }}
        onOpen={onOpenPage}
      />
      {editable && <AddPage page={page} onAdded={setEditingId} />}
      {(onOpenBlog || onOpenLanguages) && (
        <ul
          aria-label="Weitere Bereiche"
          className="m-0 mt-1 flex list-none flex-col gap-0.5 border-t border-[var(--editor-border)] p-0 pt-2"
        >
          {onOpenBlog && (
            <li>
              <button
                type="button"
                aria-current={onPage ? undefined : 'page'}
                onClick={onOpenBlog}
                className={navRowClass(!onPage)}
              >
                <FiFileText aria-hidden="true" className="size-4 shrink-0" />
                Blog
              </button>
            </li>
          )}
          {onOpenLanguages && (
            <li>
              <button type="button" onClick={onOpenLanguages} className={navRowClass(false)}>
                <FiGlobe aria-hidden="true" className="size-4 shrink-0" />
                Sprachen
              </button>
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
