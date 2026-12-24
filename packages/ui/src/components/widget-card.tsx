import { cva, type VariantProps } from 'class-variance-authority';
import { Slot } from 'radix-ui';
import {
  type ComponentProps,
  createContext,
  type ReactNode,
  useContext,
  useId,
  useState,
} from 'react';
import { type IconType } from 'react-icons';
import { PiCaretRight } from 'react-icons/pi';

import { cn } from '../lib/cn';

import { Sheet, SheetContent, SheetTitle } from './sheet';

/**
 * Wo ein Widget steht: breit links, schmal rechts, auf dem Handy als Zeile einer
 * Liste (`list`) und, angetippt, allein in einem Blatt von unten (`sheet`). Jede
 * Karte liest es hier, statt es durchgereicht zu bekommen.
 */
export type WidgetPlacement = 'main' | 'side' | 'list' | 'sheet';
export const WidgetPlacementContext = createContext<WidgetPlacement>('side');

interface WidgetCardHeaderProps {
  icon: IconType;
  title: string;
  titleId: string;
  /** Kurzer Hinweis als Abzeichen hinter dem Titel, z. B. „3 neu“. */
  badge?: string | null;
  /** Aktionen rechts vom Titel (Hinzufügen, Optionen …). */
  actions?: ReactNode;
  /** Klick auf den Titel öffnet die volle Ansicht. */
  onTitle?: (() => void) | null;
}

/** Die Aktion im Kartenkopf als Text („Hinzufügen", „Anpassen"): jedes Widget hat höchstens eine. */
export const widgetAction =
  '-mr-2.5 inline-flex min-h-11 shrink-0 cursor-pointer items-center rounded-control border-none bg-transparent px-2.5 font-[inherit] text-widget text-muted-foreground no-underline hover:bg-background-alt hover:text-foreground disabled:cursor-default disabled:opacity-50';

/** Titel eines Widgets: PT Sans ohne Fettung, Raleway trägt nur die eine große Überschrift der Seite. */
export const widgetTitle = 'font-body font-normal tracking-normal';

/** Fläche der Karte: weicher Schatten statt Rand. */
export const widgetFrame = 'rounded-widget border-0 bg-card shadow-sm';

/** Karte auf der Handy-Übersicht: derselbe Rahmen wie am Desktop. */
export const widgetListFrame = `mx-4 overflow-hidden ${widgetFrame}`;

/**
 * Seitlicher Innenabstand eines Widgets; er richtet Symbole und Aktionen einer Spalte
 * aus. Stehen zwei Spalten untereinander (Container bis 864px), haben beide denselben.
 */
export const widgetPadding = (placement: WidgetPlacement) =>
  placement === 'main' ? 'px-6' : 'px-5 @max-[864px]:px-6';

/** Der eine Kopf aller Widgets: eine Zeile, 44px hoch. */
export function WidgetCardHeader({
  icon: Icon,
  title,
  titleId,
  badge,
  actions,
  onTitle,
}: WidgetCardHeaderProps) {
  const label = (
    <>
      <Icon aria-hidden className="size-5 shrink-0 text-muted-foreground" />
      <span className="min-w-0 truncate">{title}</span>
    </>
  );
  return (
    <div className="flex min-h-11 items-center gap-2">
      <h2
        id={titleId}
        className={cn('m-0 flex min-w-0 flex-1 text-widget-title leading-tight', widgetTitle)}
      >
        {onTitle ? (
          <button
            type="button"
            onClick={onTitle}
            className="-ml-2 flex min-h-11 min-w-0 cursor-pointer items-center gap-3 rounded-control border-none bg-transparent px-2 font-[inherit] text-[length:inherit] font-normal text-inherit hover:bg-background-alt"
          >
            {label}
            <PiCaretRight aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
          </button>
        ) : (
          <span className="flex min-w-0 items-center gap-3">{label}</span>
        )}
      </h2>
      {badge && (
        <span className="shrink-0 rounded-full bg-primary-100 px-2 py-0.5 text-xs font-bold text-primary-700 dark:bg-primary-900 dark:text-primary-100">
          {badge}
        </span>
      )}
      {actions}
    </div>
  );
}

/** Eine Zeile der Handy-Übersicht: Symbol, Name, Wert. Ohne `onClick` nur der Name, mit Aktion rechts. */
export function WidgetListRow({
  icon: Icon,
  title,
  value = null,
  onClick,
  action,
}: {
  icon: IconType;
  title: string;
  value?: string | null;
  onClick: (() => void) | null;
  /** Nur ohne `onClick`: ein Knopf in einer klickbaren Zeile wäre verschachtelt. */
  action?: ReactNode;
}) {
  const label = (
    <>
      <Icon aria-hidden className="size-5 shrink-0 text-muted-foreground" />
      <span className="min-w-0 flex-1 truncate">{title}</span>
    </>
  );
  if (!onClick) {
    return (
      <div className="flex min-h-[60px] items-center gap-3 px-5 text-widget-title">
        {label}
        {action}
      </div>
    );
  }
  return (
    <button
      type="button"
      onClick={onClick}
      // Trennlinie über jeder Zeile; die der ersten liegt unter dem Kartenrand.
      className="relative -top-px flex min-h-[60px] w-full cursor-pointer items-center gap-3 border-0 border-t border-solid border-grey-100 bg-transparent px-5 py-0 text-left font-[inherit] text-widget-title text-foreground active:bg-hover-alt dark:border-grey-800"
    >
      {label}
      {value !== null && (
        <span className="shrink-0 text-widget text-muted-foreground">{value}</span>
      )}
      <PiCaretRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
    </button>
  );
}

/**
 * Ein Widget: Rahmen, Kopf, Inhalt. Ohne Inhalt bleibt es eine Zeile. Auf dem
 * Handy ist es eine Listenzeile; sie öffnet die volle Ansicht, wenn es eine
 * gibt, sonst denselben Inhalt samt Aktionen in einem Blatt.
 */
export function WidgetCard({
  children,
  ...header
}: Omit<WidgetCardHeaderProps, 'titleId'> & {
  children?: ReactNode;
}) {
  const titleId = useId();
  const placement = useContext(WidgetPlacementContext);
  const [sheetOpen, setSheetOpen] = useState(false);

  if (placement === 'list') {
    return (
      <>
        <WidgetListRow
          icon={header.icon}
          title={header.title}
          value={header.badge ?? null}
          onClick={header.onTitle ?? (() => setSheetOpen(true))}
        />
        <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
          <SheetContent
            side="bottom"
            showCloseButton={false}
            aria-describedby={undefined}
            className="max-h-[85dvh] gap-0 overflow-y-auto rounded-t-widget px-5 pt-2.5 pb-[max(1.5rem,env(safe-area-inset-bottom))]"
          >
            <div aria-hidden className="mx-auto mb-2 h-1 w-9 shrink-0 rounded-full bg-grey-300" />
            <div className="flex min-h-11 items-center gap-sm">
              <SheetTitle className="m-0 min-w-0 flex-1 text-xl font-semibold">
                {header.title}
              </SheetTitle>
              {header.actions}
            </div>
            <WidgetPlacementContext value="sheet">
              <div className="flex flex-col gap-xs">{children}</div>
            </WidgetPlacementContext>
          </SheetContent>
        </Sheet>
      </>
    );
  }

  return (
    <section
      aria-labelledby={titleId}
      className={cn('flex flex-col py-2.5', widgetFrame, widgetPadding(placement))}
    >
      <WidgetCardHeader titleId={titleId} {...header} />
      <div className="flex flex-col gap-xs pt-1 pb-2.5 empty:hidden">{children}</div>
    </section>
  );
}

interface WidgetSummaryRowProps {
  icon: IconType;
  title: string;
  /** Zugänglicher Name der Zeile, z. B. „Kontext ansehen". */
  openLabel: string;
  /** Öffnet den Dialog. */
  onOpen: () => void;
  /** „Hinzufügen", „Einladen" …; null, wo die Person das nicht darf. */
  action: ReactNode;
}

/**
 * Ein Bereich als eine Zeile: nur der Name, kein Inhalt. Mehrere davon teilen sich
 * eine Karte. Die ganze Zeile öffnet ihren Dialog; die Aktion liegt darüber und
 * bleibt ein eigener Knopf.
 */
export function WidgetSummaryRow({
  icon,
  title,
  openLabel,
  onOpen,
  action,
}: WidgetSummaryRowProps) {
  const titleId = useId();
  const placement = useContext(WidgetPlacementContext);
  if (placement === 'list') {
    return <WidgetListRow icon={icon} title={title} onClick={onOpen} />;
  }
  return (
    <section
      aria-labelledby={titleId}
      className={cn(
        'relative flex flex-col py-2 hover:bg-background-alt',
        widgetPadding(placement)
      )}
    >
      <button
        type="button"
        onClick={onOpen}
        aria-label={openLabel}
        className="absolute inset-0 cursor-pointer border-none bg-transparent p-0"
      />
      <div className="pointer-events-none relative">
        <WidgetCardHeader
          icon={icon}
          title={title}
          titleId={titleId}
          actions={action ? <span className="pointer-events-auto">{action}</span> : null}
        />
      </div>
    </section>
  );
}

/** Hinweis statt Inhalt: lädt, leer oder gescheitert. */
export function WidgetNote({ className, ...props }: ComponentProps<'p'>) {
  return <p className={cn('m-0 text-widget text-muted-foreground', className)} {...props} />;
}

/** Aussehen einer Listenzeile im Widget; der Text steht auf der Linie des Kartenkopfs. */
export const widgetRowVariants = cva(
  '-mx-2 flex items-center rounded-md px-2 text-widget text-foreground no-underline',
  {
    variants: {
      /** `sm`: eine Textzeile; `lg`: zwei Textzeilen oder ein Bild davor. */
      size: { sm: 'min-h-11 gap-md', lg: 'min-h-14 gap-3 py-2' },
      interactive: { true: 'hover:bg-background-alt', false: '' },
    },
    defaultVariants: { size: 'sm', interactive: true },
  }
);

/** Eine Listenzeile, die etwas öffnet: ein Knopf, mit `asChild` der Link des Aufrufers. */
export function WidgetRow({
  size,
  asChild = false,
  className,
  ...props
}: ComponentProps<'button'> &
  Pick<VariantProps<typeof widgetRowVariants>, 'size'> & { asChild?: boolean }) {
  if (asChild) {
    return <Slot.Root className={cn(widgetRowVariants({ size }), className)} {...props} />;
  }
  return (
    <button
      type="button"
      className={cn(
        widgetRowVariants({ size }),
        'w-[calc(100%+1rem)] cursor-pointer border-none bg-transparent text-left font-[inherit]',
        className
      )}
      {...props}
    />
  );
}
