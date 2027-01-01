import {
  SITE_BLOCKS_MAX,
  siteBlockSpec,
  type SiteBlockType,
  type SiteDraft,
} from '@gruenerator/contracts';

import { useDraft, useDraftActions } from '../../draft/SiteDraftContext';
import { useEditorStore } from '../../stores/editorStore';

/** One thing to do with a block, as the toolbar and the context menu both offer it. */
export interface BlockCommand {
  run: () => void;
  disabled: boolean;
}

/**
 * Move, copy, hide and delete for a block, with when each is possible: the block toolbar's
 * buttons and the canvas context menu are two faces of these.
 */
export function useBlockCommands(blockId: string, type: SiteBlockType) {
  const actions = useDraftActions();
  const select = useEditorStore((s) => s.select);
  const pageBlocks = (d: SiteDraft) =>
    d.pages.find((page) => page.blocks.some((block) => block.id === blockId))?.blocks ?? [];
  const index = useDraft((d) => pageBlocks(d).findIndex((block) => block.id === blockId));
  const count = useDraft((d) => pageBlocks(d).length);
  const sameType = useDraft((d) => pageBlocks(d).filter((block) => block.type === type).length);
  const hidden = useDraft((d) => pageBlocks(d)[index]?.hidden === true);
  const { max } = siteBlockSpec(type);
  return {
    hidden,
    up: { run: () => actions.moveBlock(blockId, index - 1), disabled: index <= 1 },
    down: { run: () => actions.moveBlock(blockId, index + 1), disabled: index >= count - 1 },
    copy: {
      run: () => {
        const copy = actions.duplicateBlock(blockId);
        if (copy) select({ blockId: copy, itemId: null, path: null });
      },
      disabled: !(count < SITE_BLOCKS_MAX && (max === null || sameType < max)),
    },
    hide: { run: () => actions.setBlockHidden(blockId, !hidden), disabled: false },
    remove: {
      run: () => {
        if (actions.removeBlock(blockId)) select(null);
      },
      disabled: false,
    },
  } satisfies Record<string, BlockCommand | boolean>;
}
