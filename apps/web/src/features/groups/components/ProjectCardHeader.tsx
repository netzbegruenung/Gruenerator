import { type ReactNode } from 'react';
import { type IconType } from 'react-icons';

interface ProjectCardHeaderProps {
  icon: IconType;
  title: string;
  titleId: string;
  /** Zahl oder Kurztext hinter dem Titel, z. B. die Anzahl der Mitglieder. */
  count?: string | number | null;
  /** Kurzer Hinweis als Abzeichen hinter dem Titel, z. B. „Nur für dich“. */
  badge?: string | null;
  /** Aktionen rechts vom Titel (Hinzufügen, Lupe …). */
  actions?: ReactNode;
}

/**
 * Die Aktion im Kartenkopf als Text („Hinzufügen", „Anpassen") statt Symbol —
 * jedes Widget hat genau eine, wie bei Claude.
 */
export const PROJECT_CARD_ACTION =
  'inline-flex shrink-0 cursor-pointer items-center rounded-md border-none bg-transparent px-2 py-1 font-[inherit] text-sm font-medium text-primary-600 hover:bg-muted dark:text-primary-400 disabled:cursor-default disabled:opacity-50';

/** Der eine Kopf aller Karten in der Projekt-Seitenleiste. */
export function ProjectCardHeader({
  icon: Icon,
  title,
  titleId,
  count,
  badge,
  actions,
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
      {badge && (
        <span className="shrink-0 rounded-full bg-primary-100 px-[9px] py-px text-xs font-bold text-primary-800 dark:bg-primary-900 dark:text-primary-100">
          {badge}
        </span>
      )}
      {actions}
    </div>
  );
}
