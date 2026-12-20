import { X } from 'lucide-react';
import { type ReactNode, useEffect, useRef } from 'react';

const FRAME =
  'w-80 min-w-80 max-w-80 flex flex-col border-l border-grey-200 dark:border-grey-700 bg-background dark:bg-grey-900 overflow-hidden max-md:w-full max-md:min-w-full max-md:max-w-full max-md:border-l-0';

const PLACEMENT_CLASS = {
  // Beside the editor on desktop; fullscreen above it on mobile, lifted by the
  // on-screen keyboard.
  inline: `${FRAME} max-md:fixed max-md:inset-0 max-md:z-[200] max-md:pb-[var(--mobile-keyboard-offset,0px)]`,
  // Floats over a full-bleed canvas at every width.
  overlay: `${FRAME} fixed top-0 right-0 bottom-0 z-[200] shadow-xl`,
  // A card above a button in the bottom-left corner. The parent must be
  // `position: relative`.
  floating:
    'absolute z-[30] flex flex-col overflow-hidden rounded-[20px] border border-black/8 dark:border-white/10 bg-background dark:bg-grey-900 shadow-[0_8px_24px_rgba(0,0,0,0.15)] left-4 bottom-[68px] w-[296px] h-[500px] max-h-[calc(100%-150px)] max-md:left-3 max-md:right-3 max-md:w-auto max-md:h-[470px] max-md:bottom-[calc(76px+var(--mobile-keyboard-offset,0px))]',
} as const;

interface EditorChatPanelProps {
  /** Closed panels stay mounted (hidden via CSS) so the thread survives a reopen. */
  open: boolean;
  onClose: () => void;
  closeLabel: string;
  /**
   * `inline`: close button only on mobile. `overlay`: header bar with an always-visible close.
   * `floating`: a non-modal card with a „Chat“ heading; Escape closes it.
   */
  placement: keyof typeof PLACEMENT_CLASS;
  dataTour?: string;
  children: ReactNode;
}

/** Chat frame shared by the editors (docs, sheets, presentations, boards). */
export function EditorChatPanel({
  open,
  onClose,
  closeLabel,
  placement,
  dataTour,
  children,
}: EditorChatPanelProps) {
  const floatingRef = useRef<HTMLElement>(null);
  const isFloating = placement === 'floating';

  // Escape closes the floating card while focus is inside it. A native listener,
  // because the card is a non-modal dialog, not an interactive control.
  useEffect(() => {
    const el = floatingRef.current;
    if (!isFloating || !open || !el) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      onClose();
    };
    el.addEventListener('keydown', onKeyDown);
    return () => el.removeEventListener('keydown', onKeyDown);
  }, [isFloating, open, onClose]);

  if (isFloating) {
    return (
      <section
        ref={floatingRef}
        role="dialog"
        aria-label="Chat"
        data-tour={dataTour}
        className={open ? PLACEMENT_CLASS.floating : 'hidden'}
      >
        <div className="flex items-center justify-between shrink-0 pt-2 pr-2 pb-1 pl-[18px]">
          <h2 className="m-0 font-['Raleway',sans-serif] text-lg font-semibold text-foreground-heading">
            Chat
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 items-center justify-center rounded-full text-foreground-heading hover:bg-hover-alt"
            aria-label={closeLabel}
          >
            <X size={18} />
          </button>
        </div>
        {/* Narrow card: the thread and its composer sit 10px from the edge. */}
        <div className="flex-1 min-h-0 [--thread-inline:10px]">{children}</div>
      </section>
    );
  }

  return (
    <aside data-tour={dataTour} className={open ? PLACEMENT_CLASS[placement] : 'hidden'}>
      {placement === 'overlay' ? (
        <>
          <div className="flex items-center justify-end p-2 border-b border-grey-200 dark:border-grey-700 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-grey-600 hover:bg-grey-100 hover:text-foreground dark:text-grey-300 dark:hover:bg-grey-700"
              aria-label={closeLabel}
            >
              <X size={18} />
            </button>
          </div>
          <div className="flex-1 min-h-0">{children}</div>
        </>
      ) : (
        <>
          {children}
          <button
            type="button"
            onClick={onClose}
            className="hidden max-md:flex absolute top-2 right-2 z-10 h-9 w-9 items-center justify-center rounded-lg bg-background/90 dark:bg-grey-900/90 text-grey-600 hover:bg-grey-100 hover:text-foreground dark:text-grey-300 dark:hover:bg-grey-700 shadow-sm border border-grey-200 dark:border-grey-700"
            aria-label={closeLabel}
          >
            <X size={18} />
          </button>
        </>
      )}
    </aside>
  );
}
