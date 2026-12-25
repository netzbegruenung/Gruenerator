import {
  heroLook,
  heroOf,
  siteHeroLayoutSchema,
  SITE_BLOCKS_MAX,
  SITE_BLOCK_TYPES,
} from '@gruenerator/contracts';
import { cn } from '@gruenerator/shared/utils';
import { type ReactNode, useEffect, useId } from 'react';
import { type IconType } from 'react-icons';

import { useDraft, useDraftActions } from '../../draft/SiteDraftContext';
import { useChatbots } from '../../hooks/useChatbots';
import { useSiteLocale } from '../../hooks/useSite';
import { useEditorStore } from '../../stores/editorStore';
import { SITE_BLOCK_UI } from '../blockUi';
import { HERO_LAYOUT_LABELS, HERO_LOOK_UI, HeroThumbnail } from '../hero/HeroLayoutPicker';
import { useCurrentPage } from '../useCurrentPage';

import { blockLabels } from './blockLabels';
import { BlockThumbnail } from './BlockThumbnail';

interface BlocksPanelProps {
  /** New blocks go right after this one; without a selection, at the end of the page. */
  selectedBlockId: string | null;
  onAdded: (blockId: string) => void;
}

/**
 * Adds a block of a type to the page. Each card shows the block filled with example content;
 * pointing at one marks on the canvas where it would land. Types at their limit, and a full
 * page, are greyed out.
 */
/** One card of the picker: the block as the page shows it, its icon, name and what it is for. */
function BlockCard({
  thumbnail,
  icon: Icon,
  label,
  description,
  pressed,
  disabled,
  onClick,
  onPointerEnter,
  onPointerLeave,
  onFocus,
  onBlur,
}: {
  thumbnail: ReactNode;
  icon: IconType;
  label: string;
  description: string;
  /** A look of the head: the card is a choice, not an insert. */
  pressed?: boolean;
  disabled?: boolean;
  onClick: () => void;
  onPointerEnter?: () => void;
  onPointerLeave?: () => void;
  onFocus?: () => void;
  onBlur?: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      aria-pressed={pressed}
      onPointerEnter={onPointerEnter}
      onPointerLeave={onPointerLeave}
      onFocus={onFocus}
      onBlur={onBlur}
      onClick={onClick}
      className={cn(
        'flex w-full cursor-pointer flex-col overflow-hidden rounded-lg border border-[var(--editor-border)] bg-[var(--editor-surface)] p-0 text-left transition-colors hover:enabled:border-[var(--editor-accent)] hover:enabled:bg-[var(--editor-surface-hover)] disabled:cursor-not-allowed disabled:opacity-50',
        pressed && 'border-[var(--editor-accent)] ring-2 ring-[var(--editor-accent)]'
      )}
    >
      {thumbnail}
      <span className="flex items-start gap-3 border-t border-[var(--editor-border)] p-3">
        <Icon aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-[var(--editor-accent)]" />
        <span className="flex flex-col gap-0.5">
          <span className="text-sm font-semibold text-[var(--editor-text)]">{label}</span>
          <span className="text-xs text-[var(--editor-text-secondary)]">{description}</span>
        </span>
      </span>
    </button>
  );
}

export function BlocksPanel({ selectedBlockId, onAdded }: BlocksPanelProps) {
  const page = useCurrentPage();
  const blocks = page.blocks;
  const variant = useDraft((d) => d.variant);
  const locale = useSiteLocale();
  const { addBlock, setBlockHidden, setBlockField } = useDraftActions();
  // Only the home page has the head: its three looks lead the list and swap, never add.
  const isHome = useDraft((d) => d.pages[0]?.id === page.id);
  const hero = isHome ? heroOf(blocks) : undefined;
  const headId = useId();
  const setInsertPreview = useEditorStore((s) => s.setInsertPreview);
  const targetId = useEditorStore((s) => s.insertTarget?.afterBlockId ?? null);
  const full = blocks.length >= SITE_BLOCKS_MAX;
  const chatbotsOpen = useChatbots().available;
  // A place picked with „+“ wins; else after the selected block; else at the end.
  const targetIndex = blocks.findIndex((b) => b.id === targetId);
  const selectedIndex = blocks.findIndex((b) => b.id === selectedBlockId);
  const anchorIndex = targetIndex !== -1 ? targetIndex : selectedIndex;
  const insertAt = anchorIndex === -1 ? blocks.length : anchorIndex + 1;
  const insertAfter = blocks[insertAt - 1] ?? null;
  const afterName = insertAfter ? (blockLabels(blocks).get(insertAfter.id) ?? '') : '';
  // A mark left over when the panel closes under the pointer would stay on the canvas.
  useEffect(() => () => setInsertPreview(null), [setInsertPreview]);

  return (
    <div className="flex flex-col gap-3">
      {hero && (
        <section aria-labelledby={headId} className="flex flex-col gap-2 pb-2">
          <h3 id={headId} className="m-0 text-sm font-semibold text-[var(--editor-text)]">
            Kopfbereich
          </h3>
          <ul aria-labelledby={headId} className="m-0 grid list-none grid-cols-1 gap-2 p-0">
            {siteHeroLayoutSchema.options.map((layout) => {
              const active = heroLook(hero) === layout;
              return (
                <li key={layout}>
                  <BlockCard
                    thumbnail={<HeroThumbnail layout={layout} aspectClassName="h-36" />}
                    icon={HERO_LOOK_UI[layout].icon}
                    label={HERO_LAYOUT_LABELS[layout]}
                    description={active ? 'Ausgewählt' : HERO_LOOK_UI[layout].description}
                    pressed={active}
                    onClick={() => setBlockField(hero.id, 'hero', { layout })}
                  />
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {hero && (
        <h3 className="m-0 text-sm font-semibold text-[var(--editor-text)]">Baustein hinzufügen</h3>
      )}
      <p className="m-0 text-sm text-[var(--editor-text-secondary)]">
        {full
          ? `Die Seite hat schon ${SITE_BLOCKS_MAX} Bausteine.`
          : anchorIndex === -1 || !insertAfter
            ? 'Neue Bausteine kommen ans Ende der Seite. Mit „+“ unter einem Abschnitt wählst du eine andere Stelle.'
            : `Neue Bausteine kommen hinter „${afterName}“.`}
      </p>
      <ul aria-label="Baustein hinzufügen" className="m-0 grid list-none grid-cols-1 gap-2 p-0">
        {SITE_BLOCK_TYPES.filter((spec) => !spec.pinned)
          // „Chat“ only where Chatbots are open to the person; elsewhere it would never show.
          .filter((spec) => spec.type !== 'chat' || chatbotsOpen)
          .map((spec) => {
            const ui = SITE_BLOCK_UI[spec.type];
            const Icon = ui.icon;
            const existing = blocks.filter((b) => b.type === spec.type);
            const atMax = spec.max !== null && existing.length >= spec.max;
            // A type that exists once per page and is hidden (Instagram starts that way): the
            // card shows it again instead of adding a second one.
            const hiddenSingle =
              atMax && existing.length === 1 && existing[0]?.hidden === true ? existing[0] : null;
            const canAdd = hiddenSingle !== null || !(full || atMax);
            // A hidden block comes back where it is; only a new one gets the insert mark.
            const showMark = () =>
              setInsertPreview(
                canAdd && !hiddenSingle && insertAfter
                  ? { afterBlockId: insertAfter.id, label: `${ui.label} kommt hier hin` }
                  : null
              );
            const hideMark = () => setInsertPreview(null);
            return (
              <li key={spec.type}>
                <BlockCard
                  thumbnail={<BlockThumbnail type={spec.type} locale={locale} variant={variant} />}
                  icon={Icon}
                  label={ui.label}
                  description={
                    hiddenSingle
                      ? 'Ist ausgeblendet. Wieder einblenden'
                      : atMax
                        ? 'Gibt es nur einmal pro Seite'
                        : ui.description
                  }
                  disabled={!canAdd}
                  onPointerEnter={showMark}
                  onPointerLeave={hideMark}
                  onFocus={showMark}
                  onBlur={hideMark}
                  onClick={() => {
                    hideMark();
                    if (hiddenSingle) {
                      if (setBlockHidden(hiddenSingle.id, false)) onAdded(hiddenSingle.id);
                      return;
                    }
                    const id = addBlock(page.id, spec.type, insertAt);
                    if (id) onAdded(id);
                  }}
                />
              </li>
            );
          })}
      </ul>
    </div>
  );
}
