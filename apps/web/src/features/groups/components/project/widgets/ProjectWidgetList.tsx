import { type ProjectSidebarCard } from '@gruenerator/contracts';
import { Fragment, type ReactNode, useId, useLayoutEffect, useRef } from 'react';

interface ProjectWidgetListProps {
  cards: readonly ProjectSidebarCard[];
  render: (card: ProjectSidebarCard) => ReactNode;
  hiddenCount: number;
  /** Führt in den Reiter „Widgets"; null ohne Mitgliedschaft (nichts einzurichten). */
  onCustomize: (() => void) | null;
  /**
   * `column`: untereinander in der Seitenspalte (Übersicht „Karten").
   * `grid`: als Raster mit Überschrift unter dem Composer (Übersicht „Zeitleiste").
   */
  layout: 'column' | 'grid';
}

const LINK =
  'min-h-[34px] cursor-pointer border-none bg-transparent px-0.5 font-[inherit] text-[13.5px] font-semibold text-primary-700 hover:underline dark:text-primary-300';

/** Die sichtbaren Widgets und der Weg zum Anpassen. */
export function ProjectWidgetList({
  cards,
  render,
  hiddenCount,
  onCustomize,
  layout,
}: ProjectWidgetListProps) {
  const titleId = useId();

  if (layout === 'grid') {
    return (
      <section aria-labelledby={titleId} className="flex flex-col gap-sm">
        <div className="flex items-baseline justify-between gap-xs">
          <h2 id={titleId} className="m-0 text-[15px] font-semibold">
            Widgets
          </h2>
          {onCustomize && (
            <button type="button" onClick={onCustomize} className={LINK}>
              Anpassen
            </button>
          )}
        </div>
        {/* Mauerwerk: jede Zeile ist 4 px hoch, jedes Widget belegt so viele, wie
            es braucht — keine Lücke unter einem kurzen Widget, die Reihenfolge
            bleibt zeilenweise. */}
        <div className="grid grid-cols-[repeat(auto-fill,minmax(260px,1fr))] auto-rows-[4px] gap-x-md">
          {cards.map((card) => (
            <MasonryCell key={card}>{render(card)}</MasonryCell>
          ))}
        </div>
      </section>
    );
  }

  return (
    <div className="flex flex-col gap-md">
      {cards.map((card) => (
        <Fragment key={card}>{render(card)}</Fragment>
      ))}
      {onCustomize && (
        <div className="flex items-center justify-between gap-xs px-1 text-[13.5px] text-muted-foreground">
          <span>{hiddenCount > 0 ? `${hiddenCount} ausgeblendet` : ''}</span>
          <button type="button" onClick={onCustomize} className={LINK}>
            Widgets anpassen
          </button>
        </div>
      )}
    </div>
  );
}

const ROW = 4;
// Abstand unter jedem Widget (gap-md); als Teil der Zelle, weil gap-y 0 ist.
const GAP = 16;

/**
 * Eine Zelle im Mauerwerk: misst ihren Inhalt und belegt so viele 4-px-Zeilen.
 * Schreibt direkt ins Style-Attribut — eine Höhenänderung (Widget lädt, klappt
 * auf) rendert so nichts neu.
 */
function MasonryCell({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const cell = ref.current;
    const inner = cell?.firstElementChild;
    if (!cell || !inner) return;
    const fit = () => {
      const span = Math.ceil((inner.getBoundingClientRect().height + GAP) / ROW);
      cell.style.gridRowEnd = `span ${span}`;
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(inner);
    return () => observer.disconnect();
  }, []);
  return (
    <div ref={ref} className="min-w-0">
      <div>{children}</div>
    </div>
  );
}
