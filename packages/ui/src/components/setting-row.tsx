import { type ReactNode, useId } from 'react';
import { PiCaretDown } from 'react-icons/pi';

import { cn } from '../lib/cn';

import { Collapsible, CollapsibleContent, CollapsibleTrigger } from './collapsible';

/** Eine Einstellung in einem Dialog: Name und Erklärung links, Bedienelement rechts. */
export function SettingRow({
  title,
  description,
  stacked = false,
  children,
}: {
  title: string;
  description?: string;
  /** Auf dem Handy unter dem Text: für Auswahlfelder, die neben ihm zu breit wären. */
  stacked?: boolean;
  /** Bekommt die Ids für `aria-labelledby` und `aria-describedby`. */
  children: (ids: { labelledby: string; describedby: string | undefined }) => ReactNode;
}) {
  const id = useId();
  return (
    <div
      className={cn(
        'flex items-center justify-between gap-4 py-3',
        stacked && 'max-sm:flex-col max-sm:items-start max-sm:gap-2'
      )}
    >
      <div className="min-w-0">
        <span id={`${id}t`} className="text-widget">
          {title}
        </span>
        {description && (
          <p id={`${id}d`} className="m-0 mt-0.5 text-sm text-muted-foreground">
            {description}
          </p>
        )}
      </div>
      <div className="shrink-0">
        {children({ labelledby: `${id}t`, describedby: description ? `${id}d` : undefined })}
      </div>
    </div>
  );
}

/**
 * „Erweiterte Einstellungen" am Ende eines Dialogs, zugeklappt. Was vom Üblichen abweicht, steht auch zugeklappt da.
 */
export function AdvancedSettings({
  active,
  hint,
  children,
}: {
  /** Kurztexte der Einstellungen, die nicht auf dem Standard stehen. */
  active: readonly string[];
  /** Für wen sie gelten, über den Einstellungen. */
  hint: string;
  children: ReactNode;
}) {
  return (
    <Collapsible className="border-t border-grey-200 pt-2 dark:border-grey-700">
      <CollapsibleTrigger className="group -mx-2 flex min-h-11 w-[calc(100%+1rem)] cursor-pointer items-center gap-3 rounded-control border-none bg-transparent px-2 py-1.5 text-left font-[inherit] text-widget text-foreground hover:bg-background-alt">
        <span className="min-w-0 flex-1">
          Erweiterte Einstellungen
          {active.length > 0 && (
            <span className="block truncate text-sm text-muted-foreground group-data-[state=open]:hidden">
              {active.join(' · ')}
            </span>
          )}
        </span>
        <PiCaretDown
          aria-hidden
          className="size-4 shrink-0 text-muted-foreground transition-transform group-data-[state=open]:rotate-180 motion-reduce:transition-none"
        />
      </CollapsibleTrigger>
      <CollapsibleContent>
        <p className="m-0 pt-1 text-sm text-muted-foreground">{hint}</p>
        <div className="flex flex-col divide-y divide-grey-100 dark:divide-grey-800">
          {children}
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}
