import { type ProjectBoardTask } from '@gruenerator/contracts';
import {
  createInProject,
  useGroupTaskBoard,
  useSetGroupTaskBoard,
} from '@gruenerator/shared/groups';
import {
  Button,
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@gruenerator/ui';
import { useState } from 'react';
import { PiDotsThree } from 'react-icons/pi';
import { Link, useNavigate } from 'react-router-dom';

import { dueLabel, localDay } from '../utils/boardTaskDue';

/** So viele Aufgaben zeigt die Karte; der Rest steht im Board. */
const SHOWN = 5;

interface ProjectBoardTasksCardProps {
  groupId: string;
  /** Die ins Projekt geteilten Boards, zur Auswahl. */
  boards: readonly { id: string; title: string }[];
  /** Projekt-Admin in einem nicht archivierten Projekt. */
  canLink: boolean;
  onErrorMessage?: ((message: string) => void) | undefined;
}

/**
 * „Aufgaben": die offenen Karten des verknüpften Boards, die fälligsten zuerst.
 * Ohne Board sehen nur Admins die Karte — sie verknüpfen eins oder legen es an.
 */
export function ProjectBoardTasksCard({
  groupId,
  boards,
  canLink,
  onErrorMessage,
}: ProjectBoardTasksCardProps) {
  const { data } = useGroupTaskBoard(groupId);
  const setBoard = useSetGroupTaskBoard(groupId);
  const navigate = useNavigate();
  const [mineOnly, setMineOnly] = useState(false);
  const [creating, setCreating] = useState(false);

  const board = data?.board ?? null;
  if (!data || (!board && !canLink)) return null;

  const link = (boardId: string | null) =>
    setBoard.mutate(boardId, { onError: (error: Error) => onErrorMessage?.(error.message) });

  const createBoard = async () => {
    setCreating(true);
    try {
      const id = await createInProject('board', groupId);
      await setBoard.mutateAsync(id);
      void navigate(`/boards/${id}`);
    } catch (error) {
      onErrorMessage?.(error instanceof Error ? error.message : 'Konnte nicht angelegt werden.');
    } finally {
      setCreating(false);
    }
  };

  const busy = creating || setBoard.isPending;
  const others = boards.filter((b) => b.id !== board?.id);
  const boardChoices = (
    <>
      {others.map((b) => (
        <DropdownMenuItem key={b.id} disabled={busy} onSelect={() => link(b.id)}>
          <span className="truncate">{b.title}</span>
        </DropdownMenuItem>
      ))}
      <DropdownMenuItem
        disabled={busy}
        className="font-medium text-primary-600 dark:text-primary-400"
        onSelect={() => void createBoard()}
      >
        Neues Board
      </DropdownMenuItem>
    </>
  );

  return (
    <section
      aria-labelledby="projekt-aufgaben-titel"
      className="flex flex-col gap-xs rounded-[20px] bg-card p-md shadow-sm"
    >
      <div className="flex items-center justify-between">
        <h2 id="projekt-aufgaben-titel" className="m-0 text-[17px] font-semibold">
          Aufgaben
        </h2>
        {board && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                className="-mr-1 rounded-full"
                aria-label="Optionen für Aufgaben"
                title="Optionen"
              >
                <PiDotsThree aria-hidden />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="max-w-[260px]">
              <DropdownMenuCheckboxItem checked={mineOnly} onCheckedChange={setMineOnly}>
                Nur meine
              </DropdownMenuCheckboxItem>
              <DropdownMenuItem asChild>
                <Link to={`/boards/${board.id}`}>„{board.title}“ öffnen</Link>
              </DropdownMenuItem>
              {canLink && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuLabel>Board wechseln</DropdownMenuLabel>
                  {boardChoices}
                  <DropdownMenuItem disabled={busy} onSelect={() => link(null)}>
                    Verknüpfung lösen
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>

      {board ? (
        <TaskList
          boardId={board.id}
          tasks={mineOnly ? data.tasks.filter((t) => t.mine) : data.tasks}
          openCount={mineOnly ? null : data.openCount}
          mineOnly={mineOnly}
        />
      ) : (
        <>
          <p className="m-0 text-[15px] text-muted-foreground">
            Verknüpfe ein Board, dann steht hier, was als Nächstes fällig ist.
          </p>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="outline"
                size="sm"
                className="self-start rounded-full"
                disabled={busy}
              >
                {busy ? 'Wird verknüpft …' : 'Board wählen'}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="max-w-[260px]">
              {boardChoices}
            </DropdownMenuContent>
          </DropdownMenu>
        </>
      )}
    </section>
  );
}

function TaskList({
  boardId,
  tasks,
  openCount,
  mineOnly,
}: {
  boardId: string;
  tasks: readonly ProjectBoardTask[];
  /** Alle offenen Karten des Boards; `null` beim Filter „Nur meine“. */
  openCount: number | null;
  mineOnly: boolean;
}) {
  if (tasks.length === 0) {
    return (
      <p className="m-0 text-[15px] text-muted-foreground">
        {mineOnly ? 'Dir ist nichts zugewiesen.' : 'Nichts offen.'}
      </p>
    );
  }
  const today = localDay(new Date());
  const total = openCount ?? tasks.length;
  return (
    <>
      <ul className="m-0 flex list-none flex-col p-0">
        {tasks.slice(0, SHOWN).map((task) => {
          const due = task.dueDate ? dueLabel(task.dueDate, today) : null;
          return (
            <li key={task.cardId}>
              <Link
                to={`/boards/${boardId}?card=${encodeURIComponent(task.cardId)}`}
                className="-mx-1.5 flex items-center gap-sm rounded-md px-1.5 py-1.5 hover:bg-muted"
              >
                <span className="min-w-0 flex-1 truncate text-sm">{task.title}</span>
                {due && (
                  <span
                    className={`shrink-0 text-[13px] ${due.late ? 'text-error' : 'text-muted-foreground'}`}
                  >
                    {due.text}
                  </span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
      {total > SHOWN && (
        <Link
          to={`/boards/${boardId}`}
          className="text-[13px] text-muted-foreground no-underline hover:text-foreground"
        >
          Alle {total} im Board
        </Link>
      )}
    </>
  );
}
