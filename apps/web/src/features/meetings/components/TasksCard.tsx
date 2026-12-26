import { type Meeting } from '@gruenerator/contracts';
import { toast, WidgetCard, WidgetNote } from '@gruenerator/ui';
import { useState } from 'react';
import { PiDotsThree, PiListChecks } from 'react-icons/pi';
import { Link } from 'react-router-dom';

import { ActionMenu } from '../../../components/common/ActionMenu';
import { tasksAsList } from '../copyTasks';
import { personName } from '../people';

import { ExportDialog } from './ExportDialog';
import { Person } from './Person';

import { copyToClipboard } from '@/utils/shareUtils';

export function TasksCard({ meeting }: { meeting: Meeting }) {
  const { tasks } = meeting.analysis;
  const { lastExport } = meeting;
  const [isExportOpen, setIsExportOpen] = useState(false);
  const copy = async () => {
    try {
      await copyToClipboard(tasksAsList(tasks));
      toast.success('Aufgaben kopiert.');
    } catch {
      toast.error('Die Aufgaben konnten nicht kopiert werden.');
    }
  };
  return (
    <WidgetCard
      icon={PiListChecks}
      title="Aufgaben"
      actions={
        tasks.length > 0 && (
          <ActionMenu
            actions={[
              {
                label: `${tasks.length} ${tasks.length === 1 ? 'Aufgabe' : 'Aufgaben'} in Board exportieren`,
                run: () => setIsExportOpen(true),
                opensDialog: true,
              },
              { label: 'Als Liste kopieren', run: () => void copy() },
            ]}
          >
            <button
              type="button"
              aria-label="Aufgaben: Mehr"
              title="Mehr"
              className="-mr-2.5 grid size-11 shrink-0 cursor-pointer place-items-center rounded-full border-none bg-transparent p-0 text-foreground hover:bg-hover-alt"
            >
              <PiDotsThree aria-hidden className="size-6" />
            </button>
          </ActionMenu>
        )
      }
    >
      {tasks.length === 0 ? (
        <WidgetNote>Keine Aufgaben erkannt.</WidgetNote>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-3 p-0">
          {tasks.map((task) => {
            const person = personName(meeting.voices, task);
            return (
              <li key={task.id} className="flex items-baseline gap-4 text-base leading-normal">
                <span className="min-w-0 flex-1 break-words">{task.text}</span>
                {person && (
                  <strong className="max-w-[45%] shrink-0 text-right break-words text-primary-700 dark:text-primary-200">
                    <Person name={person} unsure={task.unsure} />
                  </strong>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {lastExport && (
        <div className="mt-2 flex items-center gap-3 rounded-control bg-primary-100 px-4 py-1 text-primary-900 dark:bg-primary-900 dark:text-primary-100">
          <p className="m-0 min-w-0 flex-1 break-words">
            {`Exportiert nach „${lastExport.boardTitle}“`}
          </p>
          <Link
            to={`/boards/${lastExport.boardId}`}
            className="inline-flex min-h-11 items-center font-bold text-inherit underline"
          >
            Öffnen<span className="sr-only">: {lastExport.boardTitle}</span>
          </Link>
        </div>
      )}
      {isExportOpen && (
        <ExportDialog
          meeting={meeting}
          count={tasks.length}
          onClose={() => setIsExportOpen(false)}
        />
      )}
    </WidgetCard>
  );
}
