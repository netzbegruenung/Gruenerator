import { formatBlockTypes, SITE_BLOCKS_MAX, SITE_BLOCK_TYPES } from '@gruenerator/contracts';
import { cn } from '@gruenerator/shared/utils';
import { type ComponentProps, type ReactNode, useEffect, useId } from 'react';

import { useDraft, useDraftActions } from '../../draft/SiteDraftContext';
import { useDraftFormat } from '../../draft/useDraftFormat';
import { useChatbots } from '../../hooks/useChatbots';
import { useSiteLocale } from '../../hooks/useSite';
import { useEditorStore } from '../../stores/editorStore';
import { SITE_BLOCK_UI } from '../blockUi';
import { useCurrentPage } from '../useCurrentPage';

import { blockLabels } from './blockLabels';
import { BlockThumbnail } from './BlockThumbnail';

interface BlocksPanelProps {
  /** New blocks go right after this one; without a selection, at the end of the page. */
  selectedBlockId: string | null;
  onAdded: (blockId: string) => void;
}

/** One card of the picker: the block as the page shows it, and its name. */
function BlockCard({
  thumbnail,
  label,
  description,
  reason,
  ...button
}: {
  thumbnail: ReactNode;
  label: string;
  /** What the block is for: a tooltip, and read out. */
  description: string;
  /** Why it is greyed out, or that the card brings a hidden block back. */
  reason: string | null;
} & Pick<
  ComponentProps<'button'>,
  'disabled' | 'onClick' | 'onPointerEnter' | 'onPointerLeave' | 'onFocus' | 'onBlur'
>) {
  const descriptionId = useId();
  return (
    <button
      type="button"
      title={description}
      aria-describedby={descriptionId}
      {...button}
      className="flex h-full w-full cursor-pointer flex-col overflow-hidden rounded-lg border border-[var(--editor-border)] bg-[var(--editor-surface)] p-0 text-left transition-colors hover:enabled:border-[var(--editor-accent)] hover:enabled:bg-[var(--editor-surface-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 disabled:cursor-not-allowed"
    >
      <span className={cn('block w-full', button.disabled && 'opacity-40')}>{thumbnail}</span>
      <span className="flex min-h-11 w-full flex-1 flex-col justify-center border-t border-[var(--editor-border)] px-2 py-1.5">
        <span
          className={cn(
            'text-sm leading-tight font-semibold hyphens-auto',
            button.disabled ? 'text-[var(--editor-text-secondary)]' : 'text-[var(--editor-text)]'
          )}
        >
          {label}
        </span>
        {reason && (
          <span aria-hidden="true" className="text-xs text-[var(--editor-text-secondary)]">
            {reason}
          </span>
        )}
      </span>
      <span id={descriptionId} hidden>
        {reason ?? description}
      </span>
    </button>
  );
}

/**
 * Every block type at a glance, filled with example content; a tap adds it. Pointing at one marks
 * on the canvas where it would land. Types at their limit, and a full page, are greyed out. On a
 * desktop a popover at the „+“ (`BlockPicker`), on a phone the sheet.
 */
export function BlocksPanel({ selectedBlockId, onAdded }: BlocksPanelProps) {
  const page = useCurrentPage();
  const blocks = page.blocks;
  const variant = useDraft((d) => d.variant);
  const locale = useSiteLocale();
  const { addBlock, setBlockHidden } = useDraftActions();
  const placeId = useId();
  const setInsertPreview = useEditorStore((s) => s.setInsertPreview);
  const targetId = useEditorStore((s) => s.insertTarget?.afterBlockId ?? null);
  const full = blocks.length >= SITE_BLOCKS_MAX;
  const chatbotsOpen = useChatbots().available;
  // A form draws only some types; null is a website, which draws all.
  const drawn = formatBlockTypes(useDraftFormat());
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
      <p
        id={placeId}
        className={full ? 'm-0 text-sm text-[var(--editor-text-secondary)]' : 'sr-only'}
      >
        {full
          ? `Die Seite hat schon ${SITE_BLOCKS_MAX} Bausteine.`
          : anchorIndex === -1 || !insertAfter
            ? 'Neue Bausteine kommen ans Ende der Seite.'
            : `Neue Bausteine kommen hinter „${afterName}“.`}
      </p>
      <ul
        aria-label="Baustein hinzufügen"
        aria-describedby={placeId}
        lang="de"
        className="m-0 grid list-none grid-cols-5 gap-2 p-0 max-canvas-mobile:grid-cols-3"
      >
        {SITE_BLOCK_TYPES.filter((spec) => !spec.pinned)
          // „Chat“ only where Chatbots are open to the person; elsewhere it would never show.
          .filter((spec) => spec.type !== 'chat' || chatbotsOpen)
          .filter((spec) => drawn === null || drawn.includes(spec.type))
          .map((spec) => {
            const ui = SITE_BLOCK_UI[spec.type];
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
                  label={ui.label}
                  description={ui.description}
                  reason={hiddenSingle ? 'Wieder einblenden' : atMax ? 'Schon auf der Seite' : null}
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
