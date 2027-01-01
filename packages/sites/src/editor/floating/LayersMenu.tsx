import { useEditorStore } from '../../stores/editorStore';
import { BlockOutline } from '../sidebar/PagePanel';
import { revealBlock } from '../sidebar/revealBlock';
import { useCurrentPage } from '../useCurrentPage';

/** Clicks in a menu, dialog or popover opened from a dock menu stay inside it. */
export const keepOpenFor = (target: EventTarget | null) =>
  target instanceof Element &&
  target.closest('[role="menu"], [role="alertdialog"], [data-radix-popper-content-wrapper]') !==
    null;

/**
 * The layers of the current page (order, hide, duplicate, delete): the content of the popover
 * that the page bar (desktop) and the phone's tab bar open.
 */
export function LayersMenu() {
  const page = useCurrentPage();
  const selectedBlockId = useEditorStore((s) => s.selection?.blockId ?? null);
  const select = useEditorStore((s) => s.select);
  return (
    <BlockOutline
      page={page}
      selectedBlockId={selectedBlockId}
      onSelectBlock={(blockId) => {
        select({ blockId, itemId: null, path: null });
        revealBlock(blockId);
      }}
    />
  );
}
