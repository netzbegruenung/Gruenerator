import { personInitials } from '@gruenerator/shared/groups';
import { Button } from '@gruenerator/ui';
import { useId } from 'react';

import { type NewSinceVisit, type ProjectTab } from './projectView';
import { formatRelativeDate } from './SpaceChatsSection';

const LIST_SHOWN = 3;

interface ProjectNewCardProps {
  /** „Neu seit Montag" */
  label: string;
  lastSeenAt: string;
  news: NewSinceVisit;
  /** Gelesen: die Karte bleibt als ruhige Zeile stehen, bis die Seite verlassen wird. */
  read: boolean;
  /** Reiter, die es gibt; ein Chip springt nur in einen vorhandenen. */
  canGo: (tab: ProjectTab) => boolean;
  onGo: (tab: ProjectTab) => void;
  onReadAll: () => void;
  /** null: im Projekt kann man keinen Chat starten (System-Projekt, archiviert). */
  onSummarize: (() => void) | null;
}

/**
 * „Neu seit …" oben in der Übersicht: was andere seit dem letzten Besuch
 * geschrieben oder geteilt haben, als Chips in die Reiter und als kurze Liste.
 */
export function ProjectNewCard({
  label,
  lastSeenAt,
  news,
  read,
  canGo,
  onGo,
  onReadAll,
  onSummarize,
}: ProjectNewCardProps) {
  const titleId = useId();
  const visit = new Date(lastSeenAt).toLocaleString('de-DE', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });

  const chips: { tab: ProjectTab; count: number; text: string }[] = [
    {
      tab: 'austausch' as const,
      count: news.posts.length,
      text: news.posts.length === 1 ? 'Beitrag' : 'Beiträge',
    },
    {
      tab: 'inhalte' as const,
      count: news.contents.length,
      text: news.contents.length === 1 ? 'Inhalt' : 'Inhalte',
    },
  ].filter((c) => c.count > 0 && canGo(c.tab));

  return (
    <section
      aria-labelledby={titleId}
      className="flex flex-col gap-[11px] rounded-[20px] bg-card px-4 py-3.5 shadow-[0_2px_8px_rgba(0,0,0,0.05)]"
    >
      <div className="flex items-start gap-2.5">
        <span
          aria-hidden
          className={
            read
              ? 'mt-[5px] size-2.5 shrink-0 rounded-full bg-grey-300 dark:bg-grey-600'
              : 'mt-[5px] size-2.5 shrink-0 rounded-full bg-secondary-600 shadow-[0_0_0_4px_var(--color-primary-100)]'
          }
        />
        <div className="min-w-0 flex-1">
          <h2 id={titleId} className="m-0 text-base font-semibold">
            {read ? 'Alles gelesen' : label}
          </h2>
          <span className="text-[13px] text-muted-foreground">
            {read ? 'Neues erscheint hier beim nächsten Besuch.' : `Dein letzter Besuch: ${visit}`}
          </span>
        </div>
        {!read && (
          <Button variant="outline" size="sm" className="rounded-full" onClick={onReadAll}>
            Alles gelesen
          </Button>
        )}
      </div>
      {!read && (
        <>
          {chips.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {chips.map((c) => (
                <button
                  key={c.tab}
                  type="button"
                  onClick={() => onGo(c.tab)}
                  className="min-h-[34px] cursor-pointer rounded-full border-none bg-primary-100 px-3 text-sm text-primary-800 hover:brightness-95 dark:bg-primary-900 dark:text-primary-100"
                >
                  <b>{c.count}</b> {c.text}
                </button>
              ))}
            </div>
          )}
          <ul className="m-0 flex list-none flex-col p-0">
            {news.latest.slice(0, LIST_SHOWN).map((item) => (
              <li
                key={item.key}
                className="flex items-center gap-2.5 border-t border-grey-200 py-[7px] dark:border-grey-700"
              >
                <span
                  aria-hidden
                  className="grid size-8 shrink-0 place-items-center rounded-full bg-primary-100 text-xs font-bold text-primary-800 dark:bg-primary-900 dark:text-primary-100"
                >
                  {personInitials(item.sharedByName)}
                </span>
                <span className="min-w-0 flex-1 text-sm">
                  <b>{item.sharedByName ?? 'Jemand'}</b>{' '}
                  {item.kind === 'post' ? 'schreibt' : 'teilt'} „{item.title}“
                </span>
                {item.sharedAt ? (
                  <span className="shrink-0 text-[13px] text-muted-foreground">
                    {formatRelativeDate(item.sharedAt)}
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
          {onSummarize && (
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="brand" size="sm" className="rounded-full" onClick={onSummarize}>
                Zusammenfassen
              </Button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
