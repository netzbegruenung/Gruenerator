import { type ProjectToggle } from '@gruenerator/shared/groups';
import { WidgetCard, WidgetPlacementContext, WidgetNote, WidgetRow } from '@gruenerator/ui';
import { useContext } from 'react';
import { PiChatsCircle } from 'react-icons/pi';
import { Link } from 'react-router-dom';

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
    <WidgetCard
      icon={PiChatsCircle}
      title="Chats"
      actions={
        toggle && placement !== 'sheet' ? (
          <ProjectOptionsMenu label="Optionen für Chats" toggle={toggle} />
        ) : null
      }
    >
      {isPending ? (
        <WidgetNote>Chats werden geladen …</WidgetNote>
      ) : !loaded ? (
        <WidgetNote>
          Die Chats konnten nicht geladen werden.{' '}
          <button
            type="button"
            onClick={() => void refetch()}
            className="cursor-pointer border-none bg-transparent p-0 font-[inherit] text-widget text-foreground underline"
          >
            Erneut versuchen
          </button>
        </WidgetNote>
      ) : threads.length === 0 ? (
        <WidgetNote>Noch keine Chats im Projekt.</WidgetNote>
      ) : (
        <ul className="m-0 flex list-none flex-col p-0">
          {threads.slice(0, SHOWN[placement]).map((t) => (
            <li key={t.id}>
              <WidgetRow asChild className="justify-between">
                <Link to={chatHref(t)}>
                  <span className="min-w-0 truncate">{t.title || 'Neue Unterhaltung'}</span>
                  <span className="shrink-0 text-sm text-muted-foreground">{day(t.updatedAt)}</span>
                </Link>
              </WidgetRow>
            </li>
          ))}
        </ul>
      )}
    </WidgetCard>
  );
}
