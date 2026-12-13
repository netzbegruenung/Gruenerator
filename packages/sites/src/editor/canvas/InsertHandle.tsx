import { SITE_BLOCKS_MAX } from '@gruenerator/contracts';
import { useEffect, useMemo, useState } from 'react';
import { FiPlus } from 'react-icons/fi';

import { useEditorStore, type EditorSelection } from '../../stores/editorStore';
import { useCurrentPage } from '../useCurrentPage';

import { useAnchorRect } from './useAnchorRect';

const SIZE = 32;

/**
 * The block under the pointer inside the page. Leaving the page keeps the last one, so the
 * pointer can travel from the block onto its „+“ (which sits outside the frame).
 */
export function useHoveredBlockId(doc: Document | null): string | null {
  const [blockId, setBlockId] = useState<string | null>(null);
  useEffect(() => {
    if (!doc) return;
    const onOver = (event: Event) => {
      const target = event.target as Element | null;
      const block = target?.closest?.('[data-block-id]');
      setBlockId(block?.getAttribute('data-block-id') ?? null);
    };
    doc.addEventListener('pointerover', onOver);
    return () => doc.removeEventListener('pointerover', onOver);
  }, [doc]);
  return blockId;
}

/**
 * A „+“ on the lower edge of the block under the pointer (else the selected one): picks the
 * place right below it and opens the block picker there. Below the profile on top it adds the
 * first block after it, so every place on the page has one.
 */
export function InsertHandle({
  doc,
  canvasHeight,
}: {
  doc: Document | null;
  canvasHeight: number;
}) {
  const hovered = useHoveredBlockId(doc);
  const selectedId = useEditorStore((s) => s.selection?.blockId ?? null);
  const insertAfter = useEditorStore((s) => s.insertAfter);
  const page = useCurrentPage();
  const blockId =
    [hovered, selectedId].find((id) => id && page.blocks.some((b) => b.id === id)) ?? null;
  const anchorOf = useMemo<EditorSelection | null>(
    () => (blockId ? { blockId, itemId: null, path: null } : null),
    [blockId]
  );
  const anchor = useAnchorRect(doc, anchorOf);
  if (!blockId || !anchor || page.blocks.length >= SITE_BLOCKS_MAX) return null;

  const top = anchor.top + anchor.height - SIZE / 2;
  // Off the visible canvas there is nothing to point at.
  if (top < 0 || top > canvasHeight - SIZE) return null;

  return (
    <button
      type="button"
      // The toolbar carries the same command for the keyboard; this one is for the pointer.
      tabIndex={-1}
      aria-label="Baustein darunter einfügen"
      title="Baustein darunter einfügen"
      onClick={() => insertAfter(blockId)}
      style={{ top, left: anchor.left + anchor.width / 2 - SIZE / 2, width: SIZE, height: SIZE }}
      className="absolute z-10 flex cursor-pointer items-center justify-center rounded-full border-2 border-white bg-[var(--editor-accent)] text-white shadow-[0_2px_8px_rgba(0,0,0,0.25)] transition-transform hover:scale-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--editor-accent)]"
    >
      <FiPlus aria-hidden="true" className="size-5" />
    </button>
  );
}
