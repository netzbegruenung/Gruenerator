import { type ProjectToggle } from '@gruenerator/shared/groups';
import { useContext } from 'react';
import { PiChatsCircle } from 'react-icons/pi';
import { Link } from 'react-router-dom';

import { ProjectCard, WidgetPlacementContext } from '../../ProjectCardHeader';
import { chatHref, useProjectChats } from '../../projectChats';
import { ProjectOptionsMenu } from '../settings/ProjectOptionsMenu';

const SHOWN = { main: 8, side: 4, list: 30, sheet: 30 } as const;

const day = (iso: string) =>
  new Date(iso).toLocaleDateString('de-DE', { day: 'numeric', month: 'short' });

/** Widget „Chats": die letzten Chats im Projekt — Titel links, Datum rechts. */
export function ProjectRecentChats({
  groupId,
  toggle = null,
}: {
  groupId: string;
  /** „Neue Chats im Projekt teilen"; auf dem Handy steht es bei den Mitgliedern. */
  toggle?: ProjectToggle | null;
}) {
  const placement = useContext(WidgetPlacementContext);
  const { threads, loaded, isPending, refetch } = useProjectChats(groupId);
  return (
    <ProjectCard
      icon={PiChatsCircle}
      title="Chats"
      actions={
        toggle && placement !== 'sheet' ? (
          <ProjectOptionsMenu label="Optionen für Chats" toggle={toggle} />
        ) : null
      }
    >
      {isPending ? (
        <p className="m-0 text-[15px] text-muted-foreground">Chats werden geladen …</p>
      ) : !loaded ? (
        <p className="m-0 text-[15px] text-muted-foreground">
          Die Chats konnten nicht geladen werden.{' '}
          <button
            type="button"
            onClick={() => void refetch()}
            className="cursor-pointer border-none bg-transparent p-0 font-[inherit] text-[15px] text-foreground underline"
          >
            Erneut versuchen
          </button>
        </p>
      ) : threads.length === 0 ? (
        <p className="m-0 text-[15px] text-muted-foreground">Noch keine Chats im Projekt.</p>
      ) : (
        <ul className="m-0 flex list-none flex-col p-0">
          {threads.slice(0, SHOWN[placement]).map((t) => (
            <li key={t.id}>
              <Link
                to={chatHref(t)}
                className="-mx-2 flex min-h-11 items-center justify-between gap-md rounded-[12px] px-2 text-foreground no-underline hover:bg-background-alt"
              >
                <span className="min-w-0 truncate text-[15px]">
                  {t.title || 'Neue Unterhaltung'}
                </span>
                <span className="shrink-0 text-sm text-muted-foreground">{day(t.updatedAt)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </ProjectCard>
  );
}
