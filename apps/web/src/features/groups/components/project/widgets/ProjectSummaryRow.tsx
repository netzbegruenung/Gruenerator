import { cn } from '@gruenerator/ui';
import { type ReactNode, useContext, useId } from 'react';
import { type IconType } from 'react-icons';

import {
  cardPadding,
  ProjectCardHeader,
  ProjectListRow,
  WidgetPlacementContext,
} from '../../ProjectCardHeader';

interface ProjectSummaryRowProps {
  icon: IconType;
  title: string;
  /** Wie viele Einträge hinter der Zeile liegen. */
  count: number;
  /** Zugänglicher Name der Zeile, z. B. „Kontext ansehen". */
  openLabel: string;
  /** Öffnet die Liste. */
  onOpen: () => void;
  /** „Hinzufügen"; null, wo die Person nichts hinzufügen darf. */
  addMenu: ReactNode;
}

/**
 * Ein Bereich des Projekts als eine Zeile: nur die Zahl, kein Inhalt. Die ganze
 * Zeile öffnet die Liste; „Hinzufügen" liegt darüber und bleibt ein eigener Knopf.
 */
export function ProjectSummaryRow({
  icon,
  title,
  count,
  openLabel,
  onOpen,
  addMenu,
}: ProjectSummaryRowProps) {
  const titleId = useId();
  const placement = useContext(WidgetPlacementContext);
  if (placement === 'list') {
    return (
      <ProjectListRow icon={icon} title={title} value={count > 0 ? count : null} onClick={onOpen} />
    );
  }
  return (
    <section
      aria-labelledby={titleId}
      className={cn('relative flex flex-col py-2 hover:bg-background-alt', cardPadding(placement))}
    >
      <button
        type="button"
        onClick={onOpen}
        aria-label={openLabel}
        className="absolute inset-0 cursor-pointer border-none bg-transparent p-0"
      />
      <div className="pointer-events-none relative">
        <ProjectCardHeader
          icon={icon}
          title={title}
          titleId={titleId}
          count={count > 0 ? count : null}
          actions={addMenu ? <span className="pointer-events-auto">{addMenu}</span> : null}
        />
      </div>
    </section>
  );
}
