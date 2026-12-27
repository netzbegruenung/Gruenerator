import { type ComponentProps, type ReactNode, type RefObject, useRef } from 'react';
import { PiX } from 'react-icons/pi';

import { cn } from '../lib/cn';

import { DialogClose, DialogContent, DialogDescription, DialogTitle } from './dialog';

/**
 * Rahmen eines Dialogs zu Widget-Karten: Titel links, Aktionen und „Schließen" rechts.
 * Auf dem Handy ein Blatt von unten. Der Inhalt scrollt, der Kopf bleibt stehen.
 */
export function DialogFrame({
  title,
  description,
  hideDescription = false,
  actions,
  className,
  initialFocus,
  returnFocus,
  onInteractOutside,
  children,
}: {
  title: string;
  description?: string;
  /** Beschreibung nur vorlesen, nicht zeigen. */
  hideDescription?: boolean;
  actions?: ReactNode;
  /** Breite ab `sm`. */
  className?: string;
  /**
   * Bekommt beim Öffnen den Fokus statt „Schließen“. Wer stattdessen selbst in einem Effekt
   * fokussiert, ist zu früh: Dieses Feld gälte dann als das, von dem aus geöffnet wurde.
   */
  initialFocus?: RefObject<HTMLElement | null>;
  /**
   * Steht beim Schließen hier etwas, bekommt es den Fokus statt des Öffners. Für Dialoge,
   * deren Öffner dabei ersetzt wird oder verschwindet.
   */
  returnFocus?: RefObject<HTMLElement | null>;
  /** Ein Klick daneben; `preventDefault()` hält den Dialog offen. */
  onInteractOutside?: ComponentProps<typeof DialogContent>['onInteractOutside'];
  children: ReactNode;
}) {
  const opener = useRef<Element | null>(null);
  return (
    <DialogContent
      showCloseButton={false}
      {...(onInteractOutside && { onInteractOutside })}
      {...(!description && { 'aria-describedby': undefined })}
      onOpenAutoFocus={(event) => {
        opener.current = document.activeElement;
        if (!initialFocus?.current) return;
        event.preventDefault();
        initialFocus.current.focus();
      }}
      // Radix gibt den Fokus nur an einen `DialogTrigger` zurück, sonst geht er verloren.
      onCloseAutoFocus={(event) => {
        const target = returnFocus?.current ?? opener.current;
        if (!(target instanceof HTMLElement) || !target.isConnected) return;
        event.preventDefault();
        target.focus();
      }}
      className={cn(
        'flex max-h-[85dvh] flex-col gap-0 overflow-hidden p-0 sm:rounded-widget',
        'max-sm:top-auto max-sm:bottom-0 max-sm:left-0 max-sm:max-w-none max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-t-widget max-sm:rounded-b-none max-sm:border-x-0 max-sm:border-b-0 max-sm:data-[state=closed]:slide-out-to-bottom max-sm:data-[state=closed]:zoom-out-100 max-sm:data-[state=open]:slide-in-from-bottom max-sm:data-[state=open]:zoom-in-100',
        className
      )}
    >
      <div className="flex items-center gap-xs px-lg pt-lg pb-sm">
        <DialogTitle className="m-0 min-w-0 flex-1 text-xl font-semibold">{title}</DialogTitle>
        {actions}
        <DialogClose
          aria-label="Schließen"
          className="-mr-2 grid size-9 shrink-0 cursor-pointer place-items-center rounded-[10px] border-none bg-transparent text-foreground hover:bg-muted pointer-coarse:size-11"
        >
          <PiX aria-hidden className="size-5" />
        </DialogClose>
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-lg pb-[max(var(--spacing-large),env(safe-area-inset-bottom))]">
        {description && (
          <DialogDescription className={hideDescription ? 'sr-only' : 'm-0'}>
            {description}
          </DialogDescription>
        )}
        {children}
      </div>
    </DialogContent>
  );
}
