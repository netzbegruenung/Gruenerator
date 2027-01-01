import { useIsCanvasMobile } from '@ggraphic/editor-chrome';
import { Popover, PopoverAnchor, PopoverContent } from '@gruenerator/ui';
import { useEffect, useMemo } from 'react';

import { useEditorStore } from '../../stores/editorStore';
import { BlocksPanel } from '../sidebar/BlocksPanel';
import { DESKTOP_RAIL } from '../sidebar/tabs';
import { useAddedBlock } from '../sidebar/useAddedBlock';

import { frameOffset } from './frameOffset';

/** How far the page may still move under the open picker: the tail of a trackpad scroll. */
const SCROLL_SLACK = 48;

/**
 * The block picker on a desktop: a popover at the „+“ that asked for it, so the choice opens
 * where the block will land. A scroll of the page closes it, it cannot follow the frame. On a
 * phone the picker is the sheet of the tab „Bausteine“.
 */
export function BlockPicker({ doc }: { doc: Document }) {
  const afterBlockId = useEditorStore((s) =>
    s.sidebarTab === 'bausteine' ? (s.insertTarget?.afterBlockId ?? null) : null
  );
  const isMobile = useIsCanvasMobile();
  if (afterBlockId === null || isMobile || DESKTOP_RAIL) return null;
  return <PickerAt key={afterBlockId} doc={doc} afterBlockId={afterBlockId} />;
}

function PickerAt({ doc, afterBlockId }: { doc: Document; afterBlockId: string }) {
  const openTab = useEditorStore((s) => s.openSidebarTab);
  const onAdded = useAddedBlock();
  const plus = () =>
    doc.querySelector<HTMLElement>(`[data-editor-plus="${CSS.escape(afterBlockId)}"]`);
  const anchor = useMemo(
    () => ({
      current: {
        getBoundingClientRect: () => {
          const offset = frameOffset(doc);
          const box = doc
            .querySelector(`[data-editor-plus="${CSS.escape(afterBlockId)}"]`)
            ?.getBoundingClientRect();
          return new DOMRect(
            offset.left + (box?.left ?? 0),
            offset.top + (box?.top ?? 0),
            box?.width ?? 0,
            box?.height ?? 0
          );
        },
      },
    }),
    [doc, afterBlockId]
  );

  // Presses in the frame reach no outside-click check of this window.
  const view = doc.defaultView;
  useEffect(() => {
    if (!view) return;
    const close = () => openTab(null);
    const press = (event: Event) => {
      // The „+“ itself moves the picker, or keeps it.
      if (!(event.target as Element | null)?.closest?.('[data-editor-plus]')) close();
    };
    const from = view.scrollY;
    const scrolled = () => {
      if (Math.abs(view.scrollY - from) > SCROLL_SLACK) close();
    };
    view.addEventListener('scroll', scrolled, { passive: true });
    view.addEventListener('pointerdown', press);
    return () => {
      view.removeEventListener('scroll', scrolled);
      view.removeEventListener('pointerdown', press);
    };
  }, [view, openTab]);

  return (
    <Popover open onOpenChange={(open) => !open && openTab(null)}>
      <PopoverAnchor virtualRef={anchor} />
      <PopoverContent
        side="bottom"
        sideOffset={8}
        collisionPadding={{ top: 76, right: 12, bottom: 12, left: 12 }}
        aria-label="Bausteine"
        className="max-h-[max(260px,var(--radix-popover-content-available-height))] w-[720px] max-w-[calc(100vw-24px)] overflow-y-auto rounded-2xl p-3"
        onCloseAutoFocus={(event) => {
          // No trigger in this window: back to the „+“, unless a new block took over.
          event.preventDefault();
          if (useEditorStore.getState().selection === null) plus()?.focus({ preventScroll: true });
        }}
      >
        <BlocksPanel selectedBlockId={null} onAdded={onAdded} />
      </PopoverContent>
    </Popover>
  );
}
