import { cn, LoadingSection } from '@gruenerator/ui';
import { lazy, Suspense } from 'react';

import { PROJECT_GUTTER } from '../../ProjectCardHeader';

const EmbeddedBoard = lazy(() =>
  import('../../../../boards/BoardPage').then((m) => ({ default: m.EmbeddedBoard }))
);

interface TasksViewProps {
  /** null, solange noch nicht feststeht, welches Board verknüpft ist. */
  boardId: string | null;
  onLeave: () => void;
}

/** Aufgaben in voller Breite: das verknüpfte Board, wie es unter `/boards` steht. */
export function TasksView({ boardId, onLeave }: TasksViewProps) {
  const loading = <LoadingSection label="Board wird geladen …" />;
  return (
    // Der Rest des Fensters unter der Kopfleiste (80 px, Handy 56 px): das Board
    // rollt in sich, die Seite nicht.
    <section
      aria-label="Aufgaben"
      className="flex h-[calc(100dvh-80px)] flex-col max-md:h-[calc(100dvh-56px)] [.desktop-layout_&]:h-[calc(100dvh-80px-var(--titlebar-height))]"
    >
      <h2 className={cn('m-0 pt-6 pb-2 text-2xl font-semibold max-md:sr-only', PROJECT_GUTTER)}>
        Aufgaben
      </h2>
      {/* Die Leiste des Boards beginnt auf der Linie der Kopfleiste (`PROJECT_GUTTER`). */}
      <div className="min-h-0 flex-1 md:[&_.ec-header.ec-header--inline]:px-6! xl:[&_.ec-header.ec-header--inline]:px-8!">
        {boardId ? (
          <Suspense fallback={loading}>
            <EmbeddedBoard key={boardId} boardId={boardId} onLeave={onLeave} />
          </Suspense>
        ) : (
          loading
        )}
      </div>
    </section>
  );
}
