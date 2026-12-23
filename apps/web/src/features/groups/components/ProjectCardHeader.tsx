import { cn, Sheet, SheetContent, SheetTitle } from '@gruenerator/ui';
import { createContext, type ReactNode, useContext, useId, useState } from 'react';
import { type IconType } from 'react-icons';
import { PiCaretRight } from 'react-icons/pi';

/**
 * Wo ein Widget steht: breit links, schmal rechts, auf dem Handy als Zeile einer
 * Liste (`list`) und, angetippt, allein in einem Blatt von unten (`sheet`). Jede
 * Karte liest es hier, statt es durchgereicht zu bekommen.
 */
export type WidgetPlacement = 'main' | 'side' | 'list' | 'sheet';
export const WidgetPlacementContext = createContext<WidgetPlacement>('side');

interface ProjectCardHeaderProps {
  icon: IconType;
  title: string;
  titleId: string;
  /** Zahl oder Kurztext hinter dem Titel, z. B. die Anzahl der Mitglieder. */
  count?: string | number | null;
  /** Kurzer Hinweis als Abzeichen hinter dem Titel, z. B. „Nur für dich“. */
  badge?: string | null;
  /** Aktionen rechts vom Titel (Hinzufügen, Optionen …). */
  actions?: ReactNode;
  /** Klick auf den Titel öffnet die volle Ansicht. */
  onTitle?: (() => void) | null;
}

/** Die Aktion im Kartenkopf als Text („Hinzufügen", „Anpassen"): jedes Widget hat höchstens eine. */
export const PROJECT_CARD_ACTION =
  '-mr-2.5 inline-flex min-h-11 shrink-0 cursor-pointer items-center rounded-[14px] border-none bg-transparent px-2.5 font-[inherit] text-base text-primary-600 no-underline hover:bg-background-alt dark:text-primary-400 disabled:cursor-default disabled:opacity-50';

/** Seitenrand der Projektseite: Kopfleiste, Übersicht und Ansichten beginnen auf einer Linie. */
export const PROJECT_GUTTER = 'px-4 md:px-6 xl:px-8';

/** Rahmen aller Widgets der Projektseite. */
export const PROJECT_CARD_FRAME =
  'rounded-[24px] border border-black/8 bg-card shadow-[0_4px_12px_rgba(0,0,0,0.06)] dark:border-white/10';

/**
 * Seitlicher Innenabstand eines Widgets; er richtet Symbole und Aktionen einer Spalte
 * aus. Stehen die Spalten untereinander (`WidgetBoard`), haben beide denselben.
 */
export const cardPadding = (placement: WidgetPlacement) =>
  placement === 'main' ? 'px-6' : 'px-5 @max-[864px]:px-6';

/** Der eine Kopf aller Widgets: eine Zeile, 44px hoch. */
export function ProjectCardHeader({
  icon: Icon,
  title,
  titleId,
  count,
  badge,
  actions,
  onTitle,
}: ProjectCardHeaderProps) {
  const placement = useContext(WidgetPlacementContext);
  const label = (
    <>
      <Icon aria-hidden className="size-5 shrink-0 text-primary-600 dark:text-primary-400" />
      <span className="min-w-0 truncate">{title}</span>
    </>
  );
  return (
    <div className="flex min-h-11 items-center gap-2">
      <h2
        id={titleId}
        className={cn(
          'm-0 flex min-w-0 flex-1 font-semibold leading-tight',
          placement === 'side' ? 'text-[17px]' : 'text-xl'
        )}
      >
        {onTitle ? (
          <button
            type="button"
            onClick={onTitle}
            className="-ml-2 flex min-h-11 min-w-0 cursor-pointer items-center gap-3 rounded-[14px] border-none bg-transparent px-2 font-[inherit] text-[length:inherit] font-semibold text-inherit hover:bg-background-alt"
          >
            {label}
            <PiCaretRight aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
          </button>
        ) : (
          <span
            className={cn('flex min-w-0 items-center', placement === 'side' ? 'gap-2.5' : 'gap-3')}
          >
            {label}
          </span>
        )}
      </h2>
      {count != null && count !== '' && (
        <span className="shrink-0 text-[15px] text-muted-foreground">{count}</span>
      )}
      {badge && (
        <span className="shrink-0 rounded-full bg-primary-100 px-2 py-0.5 text-xs font-bold text-primary-700 dark:bg-primary-900 dark:text-primary-100">
          {badge}
        </span>
      )}
      {actions}
    </div>
  );
}

/** Überschrift eines Abschnitts der Handy-Übersicht; sie öffnet den Bereich. */
export function ProjectSectionTitle({ title, onClick }: { title: string; onClick: () => void }) {
  return (
    <h2 className="m-0 text-xl font-semibold">
      <button
        type="button"
        onClick={onClick}
        className="flex min-h-11 cursor-pointer items-center gap-1.5 border-none bg-transparent px-4 py-0 font-[inherit] text-[length:inherit] font-semibold text-inherit"
      >
        {title}
        <PiCaretRight aria-hidden className="size-[18px] text-muted-foreground" />
      </button>
    </h2>
  );
}

/** Eine Zeile der Handy-Übersicht: Symbol, Name, Wert. */
export function ProjectListRow({
  icon: Icon,
  title,
  value,
  onClick,
}: {
  icon: IconType;
  title: string;
  value: string | number | null;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-h-[52px] w-full cursor-pointer items-center gap-3.5 border-none bg-transparent py-0 pr-3.5 pl-4 text-left font-[inherit] text-base text-foreground active:bg-hover-alt"
    >
      <Icon aria-hidden className="size-5 shrink-0 text-primary-600 dark:text-primary-400" />
      <span className="min-w-0 flex-1 truncate">{title}</span>
      {value !== null && (
        <span className="shrink-0 text-[15px] text-muted-foreground">{value}</span>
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
export function ProjectCard({
  children,
  listValue = null,
  ...header
}: Omit<ProjectCardHeaderProps, 'titleId'> & {
  /** Was in der Listenzeile rechts steht; Vorgabe: Anzahl oder Abzeichen. */
  listValue?: string | null;
  children?: ReactNode;
}) {
  const titleId = useId();
  const placement = useContext(WidgetPlacementContext);
  const [sheetOpen, setSheetOpen] = useState(false);

  if (placement === 'list') {
    return (
      <>
        <ProjectListRow
          icon={header.icon}
          title={header.title}
          value={listValue ?? header.count ?? header.badge ?? null}
          onClick={header.onTitle ?? (() => setSheetOpen(true))}
        />
        <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
          <SheetContent
            side="bottom"
            showCloseButton={false}
            aria-describedby={undefined}
            className="max-h-[85dvh] gap-0 overflow-y-auto rounded-t-[24px] px-5 pt-2.5 pb-[max(1.5rem,env(safe-area-inset-bottom))]"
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
      className={cn('flex flex-col py-2.5', PROJECT_CARD_FRAME, cardPadding(placement))}
    >
      <ProjectCardHeader titleId={titleId} {...header} />
      <div className="flex flex-col gap-xs pt-1 pb-2.5 empty:hidden">{children}</div>
    </section>
  );
}
