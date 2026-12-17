import {
  siteBlocksOf,
  siteBlockSpec,
  type SiteBlockType,
  type SiteCardType,
} from '@gruenerator/contracts';

import { useDraft, useDraftActions } from '../../draft/SiteDraftContext';
import { useEditorStore, type EditorSelection } from '../../stores/editorStore';

import { type BlockCommand } from './useBlockCommands';

/** Each card list: what one card is called, and whether the list runs down instead of across. */
export const CARDS: Record<SiteCardType, { noun: string; vertical: boolean }> = {
  themes: { noun: 'Thema', vertical: false },
  actions: { noun: 'Aktion', vertical: false },
  highlights: { noun: 'Kernpunkt', vertical: false },
  milestones: { noun: 'Erfolg', vertical: true },
  faq: { noun: 'Frage', vertical: true },
};

export const isListType = (type: SiteBlockType): type is SiteCardType => type in CARDS;

/**
 * Move, remove and add for the selected card of a list: the block toolbar's card buttons and
 * the canvas context menu are two faces of these. `index` is -1 while no card is selected.
 */
export function useCardCommands(selection: EditorSelection, type: SiteCardType) {
  const { blockId, itemId } = selection;
  const ids = useDraft((d) => {
    const block = siteBlocksOf(d.pages).find((entry) => entry.id === blockId);
    return block && 'items' in block ? block.items.map((item) => item.id) : [];
  });
  const actions = useDraftActions();
  const select = useEditorStore((s) => s.select);
  const index = itemId === null ? -1 : ids.indexOf(itemId);
  const move = (to: number) => {
    if (itemId === null) return;
    actions.moveItem(blockId, itemId, to);
    select({ blockId, itemId, path: null });
  };
  return {
    ...CARDS[type],
    index,
    previous: { run: () => move(index - 1), disabled: index <= 0 },
    next: { run: () => move(index + 1), disabled: index === -1 || index >= ids.length - 1 },
    remove: {
      run: () => {
        if (itemId === null) return;
        actions.removeItem(blockId, itemId);
        select({ blockId, itemId: null, path: null });
      },
      disabled: index === -1,
    },
    add: {
      run: () => {
        const id = actions.addItem(blockId);
        if (id) select({ blockId, itemId: id, path: null });
      },
      disabled: ids.length >= (siteBlockSpec(type).itemMax ?? Infinity),
    },
  } satisfies Record<string, BlockCommand | string | number | boolean>;
}
