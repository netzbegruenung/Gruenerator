import { cn, LoadingSection, useIsMobile } from '@gruenerator/ui';
import { lazy, Suspense, useState } from 'react';

import { PROJECT_GUTTER } from '../../ProjectCardHeader';

const EmbeddedBoard = lazy(() =>
  import('../../../../boards/BoardPage').then((m) => ({ default: m.EmbeddedBoard }))
);

interface TasksViewProps {
  /** null, solange noch nicht feststeht, welches Board verknüpft ist. */
  boardId: string | null;
  onLeave: () => void;
  /** Auf dem Handy steht der Titel im Kopf der Seite, die Werkzeuge des Boards daneben. */
  mobileTools: HTMLElement | null;
}

/** Aufgaben in voller Breite: das verknüpfte Board, seine Werkzeuge in der Titelzeile. */
export function TasksView({ boardId, onLeave, mobileTools }: TasksViewProps) {
  const isMobile = useIsMobile();
  const [tools, setTools] = useState<HTMLElement | null>(null);
  const loading = <LoadingSection label="Board wird geladen …" />;
  return (
    // Der Rest des Fensters unter der Kopfleiste (80 px, Handy 56 px): das Board
    // rollt in sich, die Seite nicht.
    <section
      aria-label="Aufgaben"
      className="flex h-[calc(100dvh-80px)] flex-col max-md:h-[calc(100dvh-56px)] [.desktop-layout_&]:h-[calc(100dvh-80px-var(--titlebar-height))]"
    >
      <div className={cn('flex items-center pt-6 pb-2 max-md:sr-only', PROJECT_GUTTER)}>
        <h2 className="m-0 min-w-0 flex-1 text-2xl font-semibold">Aufgaben</h2>
        {!isMobile && <div ref={setTools} className="-mr-2 flex items-center gap-1" />}
      </div>
      <div className="min-h-0 flex-1">
        {boardId ? (
          <Suspense fallback={loading}>
            <EmbeddedBoard
              key={boardId}
              boardId={boardId}
              onLeave={onLeave}
              toolsSlot={isMobile ? mobileTools : tools}
            />
          </Suspense>
        ) : (
          loading
        )}
      </div>
    </section>
  );
}
