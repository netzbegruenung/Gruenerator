import { type ProjectSidebarCard } from '@gruenerator/contracts';
import { Fragment, type ReactNode } from 'react';

interface ProjectWidgetListProps {
  /** Seitenleiste: das feste Widget „Projekt" (Anweisungen, Kontext, Rezepte) zuerst. */
  fixed?: ReactNode;
  cards: readonly ProjectSidebarCard[];
  render: (card: ProjectSidebarCard) => ReactNode;
}

/** Eine Widget-Spalte: untereinander, in der Reihenfolge der Person. */
export function ProjectWidgetList({ fixed = null, cards, render }: ProjectWidgetListProps) {
  return (
    <div className="flex flex-col gap-md">
      {fixed}
      {cards.map((card) => (
        <Fragment key={card}>{render(card)}</Fragment>
      ))}
    </div>
  );
}
