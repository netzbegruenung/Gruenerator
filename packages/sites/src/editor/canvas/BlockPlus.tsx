import { SITE_BLOCKS_MAX } from '@gruenerator/contracts';
import { FiPlus } from 'react-icons/fi';

import { useEditorStore } from '../../stores/editorStore';
import { useCurrentPage } from '../useCurrentPage';

/**
 * The „+“ under a block on the editor canvas (`SiteEditSlots.afterBlock`): picks the place right
 * below it and opens the block picker there. The way to add a block on a desktop (no rail), so
 * always shown. It is part of the page, between two blocks, and moves with it; the look is
 * `[data-editor-gap]`/`[data-editor-plus]` in the frame's editor CSS.
 */
export function BlockPlus({ blockId }: { blockId: string }) {
  const insertAfter = useEditorStore((s) => s.insertAfter);
  const full = useCurrentPage().blocks.length >= SITE_BLOCKS_MAX;
  if (full) return null;
  return (
    <div data-editor-gap="">
      <button
        type="button"
        data-editor-plus=""
        // The toolbar carries the same command for the keyboard; these are for the pointer.
        tabIndex={-1}
        aria-label="Baustein darunter einfügen"
        title="Baustein darunter einfügen"
        onClick={() => insertAfter(blockId)}
      >
        <FiPlus aria-hidden="true" size={24} />
      </button>
    </div>
  );
}
