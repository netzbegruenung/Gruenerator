import { type ProjectBoardTask } from '@gruenerator/contracts';
import {
  createInProject,
  useGroupTaskBoard,
  useSetGroupTaskBoard,
} from '@gruenerator/shared/groups';
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@gruenerator/ui';
import { type ReactNode, useState } from 'react';
import { PiArrowSquareOut, PiDotsThree, PiKanban, PiPlus } from 'react-icons/pi';
import { Link, useNavigate } from 'react-router-dom';

import { dueLabel, localDay } from '../utils/boardTaskDue';

import { ProjectCardHeader } from './ProjectCardHeader';

/** So viele Aufgaben zeigt die Karte; der Rest steht im Board. */
const SHOWN = 5;

interface ProjectBoardTasksCardProps {
  groupId: string;
  /** Projekt-Admin in einem nicht archivierten Projekt. */
  canLink: boolean;
  onErrorMessage?: ((message: string) => void) | undefined;
  /** Platz für das „⋮“-Menü im Kartenkopf. */
  headerMenu?: ReactNode;
}

/**
 * „Aufgaben": die offenen Karten des verknüpften Boards, die fälligsten zuerst.
 * Ohne Board sehen nur Admins die Karte — sie verknüpfen eins oder legen es an.
 */
export function ProjectBoardTasksCard({
  groupId,
  canLink,
  onErrorMessage,
  headerMenu,
}: ProjectBoardTasksCardProps) {
  const { data } = useGroupTaskBoard(groupId);
  const setBoard = useSetGroupTaskBoard(groupId);
  const navigate = useNavigate();
  const [mineOnly, setMineOnly] = useState(false);
  const [creating, setCreating] = useState(false);

  const board = data?.board ?? null;
  if (!data || (!board && !canLink)) return null;
  // Vom Server: ins Projekt geteilt und mit Karten, also nie ein Whiteboard.
  const boards = data.boards;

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
  const newBoardItem = (
    <DropdownMenuItem
      disabled={busy}
      className="text-primary-600 dark:text-primary-400"
      onSelect={() => void createBoard()}
    >
      <PiPlus aria-hidden />
      Board anlegen
    </DropdownMenuItem>
  );

  return (
    <section
      aria-labelledby="projekt-aufgaben-titel"
      className="flex flex-col gap-xs rounded-[20px] bg-card px-md py-sm shadow-sm"
    >
      <ProjectCardHeader
        icon={PiKanban}
        title="Aufgaben"
        titleId="projekt-aufgaben-titel"
        menu={headerMenu}
        actions={
          board && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  className="rounded-full"
                  aria-label="Optionen für Aufgaben"
                  title="Optionen"
                >
                  <PiDotsThree aria-hidden />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-60">
                <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">
                  Anzeigen
                </DropdownMenuLabel>
                <DropdownMenuRadioGroup
                  value={mineOnly ? 'mine' : 'all'}
                  onValueChange={(value) => setMineOnly(value === 'mine')}
                >
                  <DropdownMenuRadioItem value="all">Alle Aufgaben</DropdownMenuRadioItem>
                  <DropdownMenuRadioItem value="mine">Nur mir zugewiesen</DropdownMenuRadioItem>
                </DropdownMenuRadioGroup>
                <DropdownMenuSeparator />
                <DropdownMenuItem asChild>
                  <Link to={`/boards/${board.id}`}>
                    <PiArrowSquareOut aria-hidden />
                    Im Board öffnen
                  </Link>
                </DropdownMenuItem>
                {canLink && (
                  <>
                    <DropdownMenuSub>
                      <DropdownMenuSubTrigger disabled={busy}>
                        <PiKanban aria-hidden />
                        Board wechseln
                      </DropdownMenuSubTrigger>
                      <DropdownMenuSubContent className="w-56">
                        <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">
                          Boards im Projekt
                        </DropdownMenuLabel>
                        <DropdownMenuRadioGroup
                          value={board.id}
                          onValueChange={(id) => {
                            if (id !== board.id) link(id);
                          }}
                        >
                          {boards.map((b) => (
                            <DropdownMenuRadioItem key={b.id} value={b.id} disabled={busy}>
                              <span className="truncate">{b.title}</span>
                            </DropdownMenuRadioItem>
                          ))}
                        </DropdownMenuRadioGroup>
                        <DropdownMenuSeparator />
                        {newBoardItem}
                      </DropdownMenuSubContent>
                    </DropdownMenuSub>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      disabled={busy}
                      className="pl-8 text-muted-foreground"
                      onSelect={() => link(null)}
                    >
                      Verknüpfung lösen
                    </DropdownMenuItem>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          )
        }
      />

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
            <DropdownMenuContent align="start" className="w-56">
              {boards.map((b) => (
                <DropdownMenuItem key={b.id} disabled={busy} onSelect={() => link(b.id)}>
                  <span className="truncate">{b.title}</span>
                </DropdownMenuItem>
              ))}
              {boards.length > 0 && <DropdownMenuSeparator />}
              {newBoardItem}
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
