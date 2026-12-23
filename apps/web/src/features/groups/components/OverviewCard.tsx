import { CardActionsMenu, cn, InteractiveCard, interactiveCardControl } from '@gruenerator/ui';
import { Children, type MouseEvent, type ReactNode, useId, useState } from 'react';
import { type IconType } from 'react-icons';
import { useNavigate } from 'react-router-dom';

import { PROJECT_CARD_FRAME, PROJECT_CARD_TITLE } from './ProjectCardHeader';

/** Runde Symbol-Knöpfe im Kopf eines Abschnitts auf `/projekte` (Sortieren, Neu …). */
export const OVERVIEW_ACTION = 'rounded-full text-muted-foreground max-md:size-11';

/** Ein Abschnitt auf `/projekte`: Titel, Aktionen rechts, darunter die Karten. */
export function OverviewSection({
  title,
  actions,
  children,
}: {
  title: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const titleId = useId();
  return (
    <section aria-labelledby={titleId} className="mt-10 max-md:mt-8">
      <div className="mb-2 flex min-h-11 items-center gap-2">
        <h2 id={titleId} className={`m-0 min-w-0 flex-1 text-xl ${PROJECT_CARD_TITLE}`}>
          {title}
        </h2>
        {actions}
      </div>
      {children}
    </section>
  );
}

const GRID = 'm-0 grid list-none grid-cols-1 gap-3 p-0 md:grid-cols-2 md:gap-4';

/** Die Karten eines Abschnitts in zwei Spalten: die ersten `limit`, der Rest auf Wunsch. */
export function OverviewGrid({
  limit = Infinity,
  children,
}: {
  limit?: number;
  children: ReactNode;
}) {
  const [expanded, setExpanded] = useState(false);
  const cards = Children.toArray(children);
  return (
    <>
      <ul className={GRID}>{expanded ? cards : cards.slice(0, limit)}</ul>
      {cards.length > limit && (
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded((v) => !v)}
          className="mt-1 -ml-2 inline-flex min-h-11 cursor-pointer items-center rounded-[12px] border-none bg-transparent px-2 font-[inherit] text-sm text-muted-foreground hover:bg-background-alt hover:text-foreground"
        >
          {expanded ? 'Weniger anzeigen' : `Alle ${cards.length} anzeigen`}
        </button>
      )}
    </>
  );
}

/** Hinweis statt der Karten: lädt, leer oder gescheitert. */
export function OverviewNote({ children }: { children: ReactNode }) {
  return <p className="m-0 text-[15px] text-muted-foreground">{children}</p>;
}

const BADGE = 'flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-full';

/** Rundes Symbol für alles, was kein eigenes Bild hat (Notebooks, Rezepte). */
export function OverviewIcon({ icon: Icon }: { icon: IconType }) {
  return (
    <span className={cn(BADGE, 'bg-background-alt text-muted-foreground')}>
      <Icon aria-hidden className="size-5" />
    </span>
  );
}

interface OverviewCardProps {
  /** Ziel der Karte; ohne `href` ist sie nicht klickbar (fremde öffentliche Projekte). */
  href?: string;
  title: string;
  /** Rundes Bild, Initialen oder Symbol vor dem Namen. */
  badge: ReactNode;
  /** Zweite Zeile in Grau; leere Teile fallen weg. */
  detail: readonly (string | null | undefined)[];
  /** Einträge im „…"-Menü; ohne Einträge und ohne `onDelete` kein Menü. */
  menu?: ReactNode;
  onDelete?: (() => void) | undefined;
  /** Eigenes Bedienelement statt des Menüs (z. B. „Beitritt anfragen"). */
  action?: ReactNode;
}

/**
 * Eine Karte auf `/projekte`, dieselbe für Projekte, Notebooks und Rezepte.
 * Ganzflächig klickbar über `InteractiveCard` (ein Tabstopp, Menü eigenständig
 * bedienbar); navigiert im Router, Modifier-Klicks gehen an den Browser (neuer
 * Tab). Mit der Maus zeigt sich das Menü erst beim Überfahren.
 */
export function OverviewCard({
  href,
  title,
  badge,
  detail,
  menu,
  onDelete,
  action,
}: OverviewCardProps) {
  const navigate = useNavigate();
  const activate = (e: MouseEvent<HTMLElement>) => {
    if (!href || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    void navigate(href);
  };
  const detailText = detail.filter(Boolean).join(' · ');
  const className = `flex min-h-[76px] items-center gap-3.5 px-5 py-3 ${PROJECT_CARD_FRAME}`;
  const content = (
    <>
      {badge}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[16px] leading-snug text-foreground">{title}</span>
        {detailText && (
          <span className="mt-0.5 block truncate text-sm leading-snug text-muted-foreground">
            {detailText}
          </span>
        )}
      </span>
      {action ? (
        <span className={cn('shrink-0', interactiveCardControl)}>{action}</span>
      ) : (
        <CardActionsMenu
          onDelete={onDelete}
          className={cn(
            interactiveCardControl,
            '-mr-2.5 [&_button]:size-9 [&_button]:text-muted-foreground max-md:[&_button]:size-11',
            'pointer-fine:opacity-0 pointer-fine:group-focus-within/card:opacity-100 pointer-fine:group-hover/card:opacity-100 has-[[aria-expanded=true]]:opacity-100'
          )}
        >
          {menu}
        </CardActionsMenu>
      )}
    </>
  );
  return (
    <li className="min-w-0">
      {href ? (
        <InteractiveCard
          href={href}
          label={title}
          onActivate={activate}
          className={cn('group/card transition-colors hover:bg-background-alt', className)}
        >
          {content}
        </InteractiveCard>
      ) : (
        <div className={className}>{content}</div>
      )}
    </li>
  );
}
