import { personInitials } from '@gruenerator/shared/groups';
import { useId } from 'react';

import { formatRelativeDate } from '../../SpaceChatsSection';
import { type NewSinceVisit, type ProjectTab } from '../projectView';

const LIST_SHOWN = 3;

interface ProjectNewCardProps {
  /** „Neu seit Montag" */
  label: string;
  lastSeenAt: string;
  news: NewSinceVisit;
  /** Gelesen: die Karte bleibt als ruhige Zeile stehen, bis die Seite verlassen wird. */
  read: boolean;
  /** Reiter, die es gibt; eine Zeile springt nur in einen vorhandenen. */
  canGo: (tab: ProjectTab) => boolean;
  onGo: (tab: ProjectTab) => void;
  onReadAll: () => void;
  /** null: im Projekt kann man keinen Chat starten (System-Projekt, archiviert). */
  onSummarize: (() => void) | null;
}

/**
 * „Neu seit …" oben in der Übersicht: was andere seit dem letzten Besuch
 * geschrieben oder geteilt haben, als kurze Liste; jede Zeile führt in ihren Reiter.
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

  const count = (n: number, one: string, many: string) =>
    n > 0 ? `${n} ${n === 1 ? one : many}` : null;
  const summary = [
    count(news.posts.length, 'Beitrag', 'Beiträge'),
    count(news.contents.length, 'Inhalt', 'Inhalte'),
  ]
    .filter(Boolean)
    .join(', ');
  const tabOf = (kind: string): ProjectTab => (kind === 'post' ? 'austausch' : 'inhalte');
  const total = news.posts.length + news.contents.length;

  if (read) {
    return (
      <section aria-labelledby={titleId} className="px-1">
        <h2 id={titleId} className="m-0 text-sm font-normal text-muted-foreground">
          Alles gelesen. Neues erscheint hier beim nächsten Besuch.
        </h2>
      </section>
    );
  }

  const textButton =
    'cursor-pointer rounded-md border-none bg-transparent px-1.5 py-1 font-[inherit] text-[13px] font-medium hover:bg-background-alt';

  return (
    <section
      aria-labelledby={titleId}
      className="flex flex-col gap-1 rounded-[20px] bg-card px-4 py-3 shadow-[0_2px_8px_rgba(0,0,0,0.05)]"
    >
      <div className="flex items-baseline gap-2">
        <h2
          id={titleId}
          title={`Dein letzter Besuch: ${visit}`}
          className="m-0 text-[15px] font-semibold"
        >
          {label}
        </h2>
        <span className="min-w-0 flex-1 truncate text-[13px] text-muted-foreground">{summary}</span>
        {onSummarize && total > 1 && (
          <button
            type="button"
            onClick={onSummarize}
            className={`${textButton} text-primary-700 dark:text-primary-300`}
          >
            Zusammenfassen
          </button>
        )}
        <button type="button" onClick={onReadAll} className={`${textButton} text-muted-foreground`}>
          Alles gelesen
        </button>
      </div>
      <ul className="m-0 flex list-none flex-col p-0">
        {news.latest.slice(0, LIST_SHOWN).map((item) => {
          const tab = tabOf(item.kind);
          const go = canGo(tab);
          const row = (
            <>
              <span
                aria-hidden
                className="grid size-6 shrink-0 place-items-center rounded-full bg-primary-100 text-[10.5px] font-bold text-primary-800 dark:bg-primary-900 dark:text-primary-100"
              >
                {personInitials(item.sharedByName)}
              </span>
              <span className="min-w-0 flex-1 truncate text-sm">
                <b className="font-semibold">{item.sharedByName ?? 'Jemand'}</b>{' '}
                <span className="text-muted-foreground">
                  {item.kind === 'post' ? 'schreibt' : 'teilt'}
                </span>{' '}
                {item.title}
              </span>
              {item.sharedAt ? (
                <span className="shrink-0 text-[12.5px] text-muted-foreground">
                  {formatRelativeDate(item.sharedAt)}
                </span>
              ) : null}
            </>
          );
          const box = 'flex w-full items-center gap-2 rounded-md px-1 py-1.5 text-left';
          return (
            <li key={item.key}>
              {go ? (
                <button
                  type="button"
                  onClick={() => onGo(tab)}
                  className={`${box} cursor-pointer border-none bg-transparent font-[inherit] text-foreground hover:bg-background-alt`}
                >
                  {row}
                </button>
              ) : (
                <div className={box}>{row}</div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
