import {
  SITE_BLOCKS_MAX,
  SITE_PAGE_TITLE_MAX,
  SITE_PAGES_MAX,
  siteBlockSpec,
  sitePageSlugProblem,
  type SitePage,
  type SitePageTemplateId,
} from '@gruenerator/contracts';
import { Button, Input, cn } from '@gruenerator/ui';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import {
  FiArrowDown,
  FiArrowUp,
  FiCopy,
  FiEye,
  FiEyeOff,
  FiHome,
  FiPlus,
  FiTrash2,
} from 'react-icons/fi';

import { Field } from '../../components/editor/common/Field';
import { useDraft, useDraftActions } from '../../draft/SiteDraftContext';
import { useFieldRegistry } from '../../hooks/useFieldRegistry';
import { useEditorStore } from '../../stores/editorStore';
import { SITE_BLOCK_UI } from '../blockUi';
import { ConfirmAlert } from '../publish/DeleteSiteDialog';
import { useCurrentPage } from '../useCurrentPage';

import { blockLabels } from './blockLabels';

interface PagePanelProps {
  selectedBlockId: string | null;
  onSelectBlock: (blockId: string) => void;
  /** The site's address, shown in front of a page's path. */
  handle?: string;
}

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

/** The current page's blocks in order: select one, move it, hide it, duplicate it or delete it. */
function BlockOutline({
  page,
  selectedBlockId,
  onSelectBlock,
}: Omit<PagePanelProps, 'handle'> & { page: SitePage }) {
  const blocks = page.blocks;
  const actions = useDraftActions();
  const labels = blockLabels(blocks);
  const listRef = useRef<HTMLOListElement>(null);
  // Where focus goes once a deleted row is gone: the next row, else the previous, else the list.
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const [pendingDelete, setPendingDelete] = useState<string | null>(null);
  const full = blocks.length >= SITE_BLOCKS_MAX;

  return (
    <div className="flex flex-col gap-3">
      <p className="m-0 text-sm text-[var(--editor-text-secondary)]">
        {blocks[0]?.type === 'hero'
          ? 'Reihenfolge und Sichtbarkeit der Bausteine. Das Profil steht immer oben.'
          : 'Reihenfolge und Sichtbarkeit der Bausteine.'}
      </p>
      <ol
        ref={listRef}
        aria-label="Bausteine der Seite"
        className="m-0 flex list-none flex-col gap-1 p-0"
      >
        {blocks.map((block, index) => {
          const ui = SITE_BLOCK_UI[block.type];
          const Icon = ui.icon;
          const label = labels.get(block.id) ?? ui.label;
          const spec = siteBlockSpec(block.type);
          const hidden = block.hidden === true;
          const atTypeMax =
            spec.max !== null && blocks.filter((b) => b.type === block.type).length >= spec.max;
          const cannotMoveUp = blocks[index - 1]?.type === 'hero' || index === 0;
          return (
            <li
              key={block.id}
              className={cn(
                'flex items-center gap-1 rounded-lg border px-2 py-1',
                selectedBlockId === block.id
                  ? 'border-[var(--editor-accent)] bg-[var(--editor-active-bg)]'
                  : 'border-[var(--editor-border)]'
              )}
            >
              <button
                type="button"
                data-block-row={block.id}
                onClick={() => onSelectBlock(block.id)}
                aria-current={selectedBlockId === block.id ? 'true' : undefined}
                className={cn(
                  'flex min-w-0 flex-1 cursor-pointer items-center gap-2 border-none bg-transparent py-1 text-left text-sm font-semibold text-[var(--editor-text)]',
                  hidden && 'text-[var(--editor-text-muted)]'
                )}
              >
                <Icon aria-hidden="true" className="size-4 shrink-0" />
                <span className="truncate">{label}</span>
                {hidden && (
                  <span className="shrink-0 text-xs font-normal text-[var(--editor-text-muted)]">
                    Ausgeblendet
                  </span>
                )}
              </button>
              {!spec.pinned && (
                <div role="group" aria-label={`${label}: Aktionen`} className="flex shrink-0">
                  <RowButton
                    label={`${label} nach oben`}
                    unavailable={cannotMoveUp}
                    reason={
                      index === 1 && blocks[0]?.type === 'hero'
                        ? 'Das Profil bleibt oben'
                        : undefined
                    }
                    onClick={() => actions.moveBlock(block.id, index - 1)}
                  >
                    <FiArrowUp />
                  </RowButton>
                  <RowButton
                    label={`${label} nach unten`}
                    unavailable={index === blocks.length - 1}
                    reason="Steht schon unten"
                    onClick={() => actions.moveBlock(block.id, index + 1)}
                  >
                    <FiArrowDown />
                  </RowButton>
                  <RowButton
                    label={hidden ? `${label} einblenden` : `${label} ausblenden`}
                    onClick={() => actions.setBlockHidden(block.id, !hidden)}
                  >
                    {hidden ? <FiEyeOff /> : <FiEye />}
                  </RowButton>
                  <RowButton
                    label={`${label} doppeln`}
                    unavailable={full || atTypeMax}
                    reason={
                      atTypeMax
                        ? 'Gibt es nur einmal pro Seite'
                        : `Die Seite hat schon ${SITE_BLOCKS_MAX} Bausteine`
                    }
                    onClick={() => {
                      const id = actions.duplicateBlock(block.id);
                      if (id) onSelectBlock(id);
                    }}
                  >
                    <FiCopy />
                  </RowButton>
                  <RowButton
                    label={`${label} löschen`}
                    onClick={() => {
                      const neighbour = blocks[index + 1] ?? blocks[index - 1];
                      returnFocusRef.current =
                        (neighbour &&
                          listRef.current?.querySelector<HTMLElement>(
                            `[data-block-row="${CSS.escape(neighbour.id)}"]`
                          )) ||
                        listRef.current;
                      setPendingDelete(block.id);
                    }}
                  >
                    <FiTrash2 />
                  </RowButton>
                </div>
              )}
            </li>
          );
        })}
      </ol>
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

/** "Startseite" and the further pages: switch between them, add a further page from a template. */
function PageList({ page }: { page: SitePage }) {
  const pages = useDraft((d) => d.pages);
  const { addPage } = useDraftActions();
  const setPage = useEditorStore((s) => s.setPage);
  const [choosing, setChoosing] = useState(false);
  const full = pages.length >= SITE_PAGES_MAX;
  const hintId = useId();
  const currentIndex = pages.findIndex((entry) => entry.id === page.id);

  return (
    <div className="flex flex-col gap-2">
      <ol aria-label="Seiten der Website" className="m-0 flex list-none flex-col gap-1 p-0">
        {pages.map((entry, index) => {
          const current = entry.id === page.id;
          return (
            <li key={entry.id}>
              <button
                type="button"
                data-page-row={entry.id}
                aria-current={current ? 'page' : undefined}
                onClick={() => setPage(index === 0 ? null : entry.id)}
                className={cn(
                  'flex w-full cursor-pointer items-center gap-2 rounded-lg border px-2 py-2 text-left text-sm font-semibold text-[var(--editor-text)]',
                  current
                    ? 'border-[var(--editor-accent)] bg-[var(--editor-active-bg)]'
                    : 'border-[var(--editor-border)] bg-transparent hover:bg-[var(--editor-surface-hover)]',
                  entry.hidden === true && 'text-[var(--editor-text-muted)]'
                )}
              >
                {index === 0 && <FiHome aria-hidden="true" className="size-4 shrink-0" />}
                <span className="truncate">{index === 0 ? 'Startseite' : pageName(entry)}</span>
                {entry.hidden === true && (
                  <span className="shrink-0 text-xs font-normal text-[var(--editor-text-muted)]">
                    Ausgeblendet
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ol>
      <Button
        type="button"
        variant="outline"
        size="sm"
        aria-expanded={choosing}
        aria-describedby={full ? hintId : undefined}
        disabled={full}
        onClick={() => setChoosing((open) => !open)}
        className="justify-start"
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
                  if (pageId) setPage(pageId);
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

/** Title, path, visibility, order and deletion of a further page. */
function PageSettings({ page, handle }: { page: SitePage; handle: string }) {
  const pages = useDraft((d) => d.pages);
  const { updatePage, movePage, removePage } = useDraftActions();
  const setPage = useEditorStore((s) => s.setPage);
  const { registerField, handleFieldFocus, handleFieldBlur } = useFieldRegistry();
  const [confirming, setConfirming] = useState(false);
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const index = pages.findIndex((entry) => entry.id === page.id);
  const titlePath = `pages.${page.id}.title`;
  const hidden = page.hidden === true;

  return (
    <div className="flex flex-col gap-1 border-t border-[var(--editor-border)] pt-3">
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
        />
      </Field>
      <SlugField key={page.id} page={page} handle={handle} />
      <div
        role="group"
        aria-label="Unterseite: Aktionen"
        className="flex flex-wrap items-center gap-1"
      >
        <RowButton
          label="Unterseite nach oben"
          unavailable={index <= 1}
          reason="Steht schon oben"
          onClick={() => movePage(page.id, index - 1)}
        >
          <FiArrowUp />
        </RowButton>
        <RowButton
          label="Unterseite nach unten"
          unavailable={index === pages.length - 1}
          reason="Steht schon unten"
          onClick={() => movePage(page.id, index + 1)}
        >
          <FiArrowDown />
        </RowButton>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => updatePage(page.id, { hidden: !hidden })}
        >
          {hidden ? <FiEyeOff aria-hidden="true" /> : <FiEye aria-hidden="true" />}
          {hidden ? 'Einblenden' : 'Ausblenden'}
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={(e) => {
            returnFocusRef.current =
              document.querySelector<HTMLElement>(
                `[data-page-row="${CSS.escape(pages[0]!.id)}"]`
              ) ?? e.currentTarget;
            setConfirming(true);
          }}
        >
          <FiTrash2 aria-hidden="true" />
          Löschen
        </Button>
      </div>
      <ConfirmAlert
        open={confirming}
        onOpenChange={setConfirming}
        title="Unterseite löschen?"
        description="Ihre Bausteine werden mit gelöscht."
        confirmLabel="Löschen"
        returnFocusRef={returnFocusRef}
        onConfirm={() => {
          setConfirming(false);
          removePage(page.id);
          setPage(null);
        }}
      />
    </div>
  );
}

/** The site's pages, the settings of the chosen one, and its blocks in order. */
export function PagePanel({ selectedBlockId, onSelectBlock, handle = 'vorschau' }: PagePanelProps) {
  const page = useCurrentPage();
  const isHome = useDraft((d) => d.pages[0]?.id === page.id);
  return (
    <div className="flex flex-col gap-4">
      <PageList page={page} />
      {!isHome && <PageSettings page={page} handle={handle} />}
      <div className="border-t border-[var(--editor-border)] pt-3">
        <BlockOutline page={page} selectedBlockId={selectedBlockId} onSelectBlock={onSelectBlock} />
      </div>
    </div>
  );
}
