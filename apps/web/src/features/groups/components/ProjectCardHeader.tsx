import { type ReactNode } from 'react';
import { type IconType } from 'react-icons';

interface ProjectCardHeaderProps {
  icon: IconType;
  title: string;
  titleId: string;
  /** Zahl oder Kurztext hinter dem Titel, z. B. die Anzahl der Mitglieder. */
  count?: string | number | null;
  /** Aktionen rechts vom Titel (Hinzufügen, Lupe …). */
  actions?: ReactNode;
  /** Platz für das „⋮“-Menü der Karte, ganz rechts. */
  menu?: ReactNode;
}

/** Der eine Kopf aller Karten in der Projekt-Seitenleiste. */
export function ProjectCardHeader({
  icon: Icon,
  title,
  titleId,
  count,
  actions,
  menu,
}: ProjectCardHeaderProps) {
  return (
    <div className="flex items-center gap-sm">
      <Icon aria-hidden className="size-5 shrink-0 text-primary-600 dark:text-primary-400" />
      <h2 id={titleId} className="m-0 min-w-0 flex-1 truncate text-[15px] font-semibold">
        {title}
      </h2>
      {count != null && count !== '' && (
        <span className="shrink-0 text-[13px] text-muted-foreground">{count}</span>
      )}
      {actions}
      {menu}
    </div>
  );
}
