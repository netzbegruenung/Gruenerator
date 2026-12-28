import { useEditorStore } from '../../stores/editorStore';

import { revealBlock } from './revealBlock';

/** After adding a block: shows it on the page and opens its form. */
export function useAddedBlock(): (blockId: string) => void {
  const select = useEditorStore((s) => s.select);
  const openElementPanel = useEditorStore((s) => s.openElementPanel);
  return (blockId) => {
    select({ blockId, itemId: null, path: null });
    revealBlock(blockId);
    openElementPanel('details');
  };
}
