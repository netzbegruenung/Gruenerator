import { describeRecurrence } from '@gruenerator/shared/grueneratoren';
import { PiClockCounterClockwise } from 'react-icons/pi';
import { Link } from 'react-router-dom';

import { useRecurringTasks } from '../../recurring-tasks/api';
import { useScheduledTasksEnabled } from '../../recurring-tasks/useScheduledTasksEnabled';

import { PROJECT_CARD_ACTION, ProjectCard } from './ProjectCardHeader';

const SHOWN = 3;

/**
 * „Wiederkehrend": die wiederkehrenden Aufgaben der Person in diesem Projekt (die
 * Aufgabe gehört der Person, nicht dem Projekt — andere Mitglieder sehen ihre
 * eigenen). „+" öffnet den Editor mit vorgewähltem Projekt.
 */
/**
 * `archived`: ein archiviertes Projekt nimmt nichts Neues an, also keine neue
 * Aufgabe; seine Aufgaben ruhen (der Scheduler überspringt sie, #5951).
 */
export function ProjectTasksCard({ groupId, archived }: { groupId: string; archived: boolean }) {
  const { data: tasks = [] } = useRecurringTasks();
  const own = tasks.filter((t) => t.groupId === groupId);
  // Experimental feature, off by default (Settings → Allgemein → Experimentell).
  if (!useScheduledTasksEnabled()) return null;

  return (
    <ProjectCard
      icon={PiClockCounterClockwise}
      title="Wiederkehrend"
      actions={
        !archived && (
          <Link
            to={`/wiederkehrend/neu?projekt=${groupId}`}
            aria-label="Wiederkehrende Aufgabe hinzufügen"
            className={PROJECT_CARD_ACTION}
          >
            Hinzufügen
          </Link>
        )
      }
    >
      {archived && own.length > 0 && (
        <p className="m-0 text-xs text-muted-foreground">
          Pausiert, solange das Projekt archiviert ist.
        </p>
      )}
      {own.length === 0 ? (
        <p className="m-0 text-[15px] text-muted-foreground">
          Aufträge, die der Grünerator regelmäßig erledigt.
        </p>
      ) : (
        <ul className="m-0 flex list-none flex-col p-0">
          {own.slice(0, SHOWN).map((task) => (
            <li key={task.id}>
              <Link
                to={`/wiederkehrend?task=${task.id}`}
                className="-mx-2 flex min-h-14 flex-col justify-center rounded-[12px] px-2 py-2 text-foreground no-underline hover:bg-background-alt"
              >
                <span className="truncate text-[15px] font-semibold">{task.title}</span>
                <span className="truncate text-sm text-muted-foreground">
                  {describeRecurrence(task.recurrence)}
                  {task.enabled && !archived ? '' : ' · pausiert'}
                </span>
              </Link>
            </li>
          ))}
          {own.length > SHOWN && (
            <li>
              <Link to="/wiederkehrend" className="text-sm text-muted-foreground underline">
                Alle {own.length} wiederkehrenden
              </Link>
            </li>
          )}
        </ul>
      )}
    </ProjectCard>
  );
}
