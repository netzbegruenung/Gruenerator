import { cn } from '@gruenerator/ui';
import { useId } from 'react';
import { PiChatsCircle } from 'react-icons/pi';
import { Link } from 'react-router-dom';

import { ProjectCardHeader } from '../../ProjectCardHeader';
import { chatHref, useProjectChats } from '../../SpaceChatsSection';

const SHOWN = { main: 8, side: 4 } as const;

const day = (iso: string) =>
  new Date(iso).toLocaleDateString('de-DE', { day: 'numeric', month: 'short' });

/**
 * Widget „Chats": die letzten Chats im Projekt als schlichte Liste — Titel
 * links, Datum rechts, eine Linie dazwischen. Im Hauptbereich ohne Kasten,
 * in der Seitenleiste als Karte wie die übrigen Widgets.
 */
export function ProjectRecentChats({
  groupId,
  placement,
}: {
  groupId: string;
  placement: 'main' | 'side';
}) {
  const side = placement === 'side';
  const titleId = useId();
  const { threads, loaded } = useProjectChats(groupId);
  if (!loaded) return null;
  return (
    <section
      aria-labelledby={titleId}
      className={cn('flex flex-col', side && 'gap-xs rounded-[20px] bg-card px-md py-sm shadow-sm')}
    >
      {side ? (
        <ProjectCardHeader icon={PiChatsCircle} title="Chats" titleId={titleId} />
      ) : (
        <h2 id={titleId} className="m-0 pb-2 text-[15px] font-normal text-muted-foreground">
          Chats
        </h2>
      )}
      {threads.length === 0 ? (
        <p className="m-0 py-sm text-[15px] text-muted-foreground">Noch keine Chats im Projekt.</p>
      ) : (
        <ul className="m-0 flex list-none flex-col p-0">
          {threads.slice(0, SHOWN[placement]).map((t) => (
            <li
              key={t.id}
              className="border-b border-grey-200 last:border-b-0 dark:border-grey-700"
            >
              <Link
                to={chatHref(t)}
                className={cn(
                  'flex items-baseline justify-between gap-md text-foreground no-underline hover:underline',
                  side ? 'py-2 text-sm' : 'py-3.5 text-[15px]'
                )}
              >
                <span className="min-w-0 truncate">{t.title || 'Neue Unterhaltung'}</span>
                <span className="shrink-0 text-muted-foreground">{day(t.updatedAt)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
