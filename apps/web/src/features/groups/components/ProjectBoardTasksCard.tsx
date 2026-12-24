import { type ProjectBoardTask } from '@gruenerator/contracts';
import {
  createInProject,
  dueLabel,
  localDay,
  MOBILE_TASKS_SHOWN,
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
import { useContext, useState } from 'react';
import { PiArrowSquareOut, PiDotsThree, PiKanban, PiPlus } from 'react-icons/pi';
import { Link, useNavigate } from 'react-router-dom';

import {
  PROJECT_CARD_ACTION,
  ProjectCard,
  PROJECT_LIST_FRAME,
  ProjectListRow,
  WidgetPlacementContext,
} from './ProjectCardHeader';

/** So viele Aufgaben zeigt die Karte; der Rest steht im Board. */
const SHOWN = 5;

interface ProjectBoardTasksCardProps {
  groupId: string;
  /** Projekt-Admin in einem nicht archivierten Projekt. */
  canLink: boolean;
  /** Öffnet das Board in voller Breite; null, wo die Karte nur etwas zeigt. */
  onOpen: (() => void) | null;
  onErrorMessage?: ((message: string) => void) | undefined;
}

/**
 * „Aufgaben": die offenen Karten des verknüpften Boards, die fälligsten zuerst.
 * Ohne Board sehen nur Admins die Karte — sie verknüpfen eins oder legen es an.
 * Auf dem Handy eine Liste mit den nächsten Aufgaben, ohne Optionen.
 */
export function ProjectBoardTasksCard({
  groupId,
  canLink,
  onOpen,
  onErrorMessage,
}: ProjectBoardTasksCardProps) {
  const { data } = useGroupTaskBoard(groupId);
  const setBoard = useSetGroupTaskBoard(groupId);
  const navigate = useNavigate();
  const placement = useContext(WidgetPlacementContext);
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

  const chooseBoard = (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" className={PROJECT_CARD_ACTION} disabled={busy}>
          {busy ? 'Wird verknüpft …' : 'Board wählen'}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        {boards.map((b) => (
          <DropdownMenuItem key={b.id} disabled={busy} onSelect={() => link(b.id)}>
            <span className="truncate">{b.title}</span>
          </DropdownMenuItem>
        ))}
        {boards.length > 0 && <DropdownMenuSeparator />}
        {newBoardItem}
      </DropdownMenuContent>
    </DropdownMenu>
  );

  if (placement === 'list') {
    return (
      <section aria-label="Aufgaben" className={PROJECT_LIST_FRAME}>
        {board && onOpen ? (
          <ProjectListRow icon={PiKanban} title="Aufgaben" value={null} onClick={onOpen} />
        ) : (
          <div className="flex min-h-[60px] items-center gap-3 px-5 text-[17px]">
            <PiKanban aria-hidden className="size-5 shrink-0 text-muted-foreground" />
            <span className="flex-1">Aufgaben</span>
            {!board && chooseBoard}
          </div>
        )}
        {board && (
          <div className="px-5 pb-3">
            <TaskList
              boardId={board.id}
              tasks={data.tasks}
              openCount={data.openCount}
              mineOnly={false}
              shown={MOBILE_TASKS_SHOWN}
            />
          </div>
        )}
      </section>
    );
  }

  return (
    <ProjectCard
      icon={PiKanban}
      title="Aufgaben"
      onTitle={board ? onOpen : null}
      actions={
        board ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                className="-mr-2 rounded-full"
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
                <DropdownMenuRadioItem value="all">Alle</DropdownMenuRadioItem>
                <DropdownMenuRadioItem value="mine">Meine</DropdownMenuRadioItem>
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
        ) : (
          chooseBoard
        )
      }
    >
      {board && (
        <TaskList
          boardId={board.id}
          tasks={mineOnly ? data.tasks.filter((t) => t.mine) : data.tasks}
          openCount={mineOnly ? null : data.openCount}
          mineOnly={mineOnly}
        />
      )}
    </ProjectCard>
  );
}

function TaskList({
  boardId,
  tasks,
  openCount,
  mineOnly,
  shown = SHOWN,
}: {
  boardId: string;
  tasks: readonly ProjectBoardTask[];
  /** Alle offenen Karten des Boards; `null` beim Filter „Nur meine“. */
  openCount: number | null;
  mineOnly: boolean;
  shown?: number;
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
        {tasks.slice(0, shown).map((task) => {
          const due = task.dueDate ? dueLabel(task.dueDate, today) : null;
          return (
            <li key={task.cardId}>
              <Link
                to={`/boards/${boardId}?card=${encodeURIComponent(task.cardId)}`}
                className="-mx-2 flex min-h-11 items-center gap-md rounded-[12px] px-2 text-foreground no-underline hover:bg-background-alt"
              >
                <span className="min-w-0 flex-1 truncate text-[15px]">{task.title}</span>
                {due && (
                  <span
                    className={`shrink-0 text-sm ${due.late ? 'text-error dark:text-red-300' : 'text-muted-foreground'}`}
                  >
                    {due.text}
                  </span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
      {total > shown && (
        <Link
          to={`/boards/${boardId}`}
          className="inline-flex items-center text-sm text-muted-foreground no-underline hover:text-foreground max-md:min-h-11"
        >
          Alle {total} im Board
        </Link>
      )}
    </>
  );
}
