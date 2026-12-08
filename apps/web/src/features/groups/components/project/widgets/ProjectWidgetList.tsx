import { type ProjectSidebarCard } from '@gruenerator/contracts';
import { Fragment, type ReactNode } from 'react';

interface ProjectWidgetListProps {
  cards: readonly ProjectSidebarCard[];
  render: (card: ProjectSidebarCard) => ReactNode;
  hiddenCount: number;
  /** Führt in den Reiter „Widgets"; null ohne Mitgliedschaft (nichts einzurichten). */
  onCustomize: (() => void) | null;
}

/** Die sichtbaren Widgets untereinander, darunter der Weg zum Anpassen. */
export function ProjectWidgetList({
  cards,
  render,
  hiddenCount,
  onCustomize,
}: ProjectWidgetListProps) {
  return (
    <>
      {cards.map((card) => (
        <Fragment key={card}>{render(card)}</Fragment>
      ))}
      {onCustomize && (
        <div className="flex items-center justify-between gap-xs px-1 text-[13.5px] text-muted-foreground">
          <span>{hiddenCount > 0 ? `${hiddenCount} ausgeblendet` : ''}</span>
          <button
            type="button"
            onClick={onCustomize}
            className="min-h-[34px] cursor-pointer border-none bg-transparent px-0.5 font-[inherit] text-[13.5px] font-semibold text-primary-700 hover:underline dark:text-primary-300"
          >
            Widgets anpassen
          </button>
        </div>
      )}
    </>
  );
}
