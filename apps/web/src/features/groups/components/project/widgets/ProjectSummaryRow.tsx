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
  /** Zugänglicher Name der Zeile, z. B. „Kontext ansehen". */
  openLabel: string;
  /** Öffnet den Dialog. */
  onOpen: () => void;
  /** „Hinzufügen", „Einladen" …; null, wo die Person das nicht darf. */
  action: ReactNode;
}

/**
 * Ein Bereich des Projekts als eine Zeile: nur der Name, kein Inhalt. Die ganze
 * Zeile öffnet ihren Dialog; die Aktion liegt darüber und bleibt ein eigener Knopf.
 */
export function ProjectSummaryRow({
  icon,
  title,
  openLabel,
  onOpen,
  action,
}: ProjectSummaryRowProps) {
  const titleId = useId();
  const placement = useContext(WidgetPlacementContext);
  if (placement === 'list') {
    return <ProjectListRow icon={icon} title={title} value={null} onClick={onOpen} />;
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
          actions={action ? <span className="pointer-events-auto">{action}</span> : null}
        />
      </div>
    </section>
  );
}
