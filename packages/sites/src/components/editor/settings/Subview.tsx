import { SIDEBAR_PANEL_ID, useIsCanvasMobile } from '@ggraphic/editor-chrome';
import { cn } from '@gruenerator/shared/utils';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { FiChevronLeft } from 'react-icons/fi';

import { useEditorStore } from '../../../stores/editorStore';

/**
 * The panel scrolls as a whole and stays mounted: a new view would open where the last one was.
 * Not when the view opened for a field (a publish issue): that one is focused and scrolling in.
 */
export function scrollPanelToTop(within: HTMLElement | null) {
  const field = document.activeElement?.closest('input, textarea, select');
  if (field && within?.contains(field)) return;
  const scroller = within?.closest('.sidebar-panel__content');
  if (scroller) scroller.scrollTop = 0;
}

/** The title row of the phone sheet, once the sheet is there; null on a desktop. */
function useSheetTitleRow(): Element | null {
  const isMobile = useIsCanvasMobile();
  const [row, setRow] = useState<Element | null>(null);
  useLayoutEffect(() => {
    const heading = isMobile
      ? document.getElementById(SIDEBAR_PANEL_ID)?.querySelector('h2')
      : null;
    setRow(heading?.parentElement ?? null);
  }, [isMobile]);
  return row;
}

/**
 * A subview: the panel's title row names it (`settingsTitle`), so it brings only the way back
 * and labels itself for screen readers by that title. On a phone „Zurück“ sits in that title row,
 * where it stays while the form scrolls.
 */
export function Subview({
  title,
  backLabel = 'Einstellungen',
  onBack,
  children,
}: {
  title: string;
  /** Where the way back leads. */
  backLabel?: string;
  onBack: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLElement>(null);
  const setSettingsTitle = useEditorStore((s) => s.setSettingsTitle);
  const titleRow = useSheetTitleRow();
  useEffect(() => {
    setSettingsTitle(title);
    return () => setSettingsTitle(null);
  }, [title, setSettingsTitle]);
  // By title: a view inside a view (Chatbot) changes only that.
  useLayoutEffect(() => scrollPanelToTop(ref.current), [title]);

  const back = (
    <button
      type="button"
      onClick={onBack}
      aria-label={titleRow ? `Zurück zu ${backLabel}` : undefined}
      className={cn(
        'flex min-h-11 items-center gap-1 rounded-md font-semibold text-primary-600 focus-visible:outline-2 focus-visible:outline-primary-600 dark:text-primary-400',
        // Drawn first in the row although the portal appends it.
        titleRow
          ? 'order-first -ms-3 w-11 shrink-0 justify-center'
          : '-ms-1 mb-3 px-1 hover:underline'
      )}
    >
      <FiChevronLeft aria-hidden="true" className="size-5" />
      {!titleRow && backLabel}
    </button>
  );
  return (
    <section ref={ref} aria-label={title}>
      {titleRow ? createPortal(back, titleRow) : back}
      {children}
    </section>
  );
}
