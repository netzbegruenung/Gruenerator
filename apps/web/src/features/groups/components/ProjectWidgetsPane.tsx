import {
  type Announcements,
  closestCenter,
  DndContext,
  type DragEndEvent,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import {
  arrayMove,
  rectSortingStrategy,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { type ProjectSidebarCard } from '@gruenerator/contracts';
import { cn } from '@gruenerator/ui';
import { type ReactNode } from 'react';
import { PiDotsSixVertical, PiEyeSlash, PiPlus } from 'react-icons/pi';

import { AI_CONTEXT_CARDS, PROJECT_SIDEBAR_CARD_LABELS } from './ProjectCardMenu';

export interface ProjectWidget {
  id: ProjectSidebarCard;
  node: ReactNode;
}

interface ProjectWidgetsPaneProps {
  /** Sichtbare Widgets in der Reihenfolge der Person. */
  widgets: ProjectWidget[];
  /** Verfügbare, aber ausgeblendete Widgets. */
  hidden: ProjectSidebarCard[];
  /** Nur Mitglieder ordnen und blenden aus; alle anderen sehen nur die Widgets. */
  editable: boolean;
  /** Neue Reihenfolge der sichtbaren Widgets. */
  onReorder: (ids: ProjectSidebarCard[]) => void;
  onHide: (id: ProjectSidebarCard) => void;
  onShow: (id: ProjectSidebarCard) => void;
  /** null: nichts angepasst, also nichts zurückzusetzen. */
  onReset: (() => void) | null;
}

const label = (id: unknown) => PROJECT_SIDEBAR_CARD_LABELS[id as ProjectSidebarCard] ?? '';

// dnd-kit spricht von Haus aus Englisch.
const announcements: Announcements = {
  onDragStart: ({ active }) => `${label(active.id)} aufgenommen.`,
  onDragOver: ({ active, over }) =>
    over ? `${label(active.id)} jetzt an der Stelle von ${label(over.id)}.` : undefined,
  onDragEnd: ({ active, over }) =>
    over ? `${label(active.id)} abgelegt.` : `${label(active.id)} zurückgelegt.`,
  onDragCancel: ({ active }) => `Verschieben abgebrochen, ${label(active.id)} bleibt, wo es war.`,
};
const screenReaderInstructions = {
  draggable:
    'Leertaste nimmt das Widget auf. Pfeiltasten verschieben es, Leertaste legt es ab, Escape bricht ab.',
};

/**
 * Reiter „Widgets“: alle Widgets in voller Breite, als Raster, das mit dem
 * Bildschirm mitwächst. Am Griff sortieren (Maus, Touch oder Tastatur); die
 * Reihenfolge gilt auch für die Seitenleiste der Übersicht.
 */
export function ProjectWidgetsPane({
  widgets,
  hidden,
  editable,
  onReorder,
  onHide,
  onShow,
  onReset,
}: ProjectWidgetsPaneProps) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );
  const ids = widgets.map((w) => w.id);

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const from = ids.indexOf(active.id as ProjectSidebarCard);
    const to = ids.indexOf(over.id as ProjectSidebarCard);
    if (from < 0 || to < 0) return;
    onReorder(arrayMove(ids, from, to));
  };

  const grid = (
    <ul className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(min(100%,320px),1fr))] items-start gap-md p-0">
      {widgets.map((w) =>
        editable ? (
          <SortableWidget key={w.id} id={w.id} onHide={onHide}>
            {w.node}
          </SortableWidget>
        ) : (
          <li key={w.id} className="flex min-w-0 flex-col">
            {w.node}
          </li>
        )
      )}
    </ul>
  );

  return (
    <div className="flex flex-col gap-md">
      {editable && (
        <div className="flex flex-wrap items-center gap-x-md gap-y-xs text-[13.5px] text-muted-foreground">
          <span className="min-w-0 flex-1">
            Am Griff <PiDotsSixVertical aria-hidden className="inline size-4 align-[-3px]" />{' '}
            ziehen, um zu sortieren. Die Übersicht zeigt dieselbe Reihenfolge.
          </span>
          {onReset && (
            <button
              type="button"
              onClick={onReset}
              className="min-h-[34px] cursor-pointer border-none bg-transparent px-0.5 font-[inherit] text-[13.5px] font-semibold text-primary-700 hover:underline dark:text-primary-300"
            >
              Standard wiederherstellen
            </button>
          )}
        </div>
      )}

      {editable ? (
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragEnd={onDragEnd}
          accessibility={{ announcements, screenReaderInstructions }}
        >
          <SortableContext items={ids} strategy={rectSortingStrategy}>
            {grid}
          </SortableContext>
        </DndContext>
      ) : (
        grid
      )}

      {editable && hidden.length > 0 && (
        <section aria-labelledby="widgets-ausgeblendet" className="flex flex-col gap-sm">
          <h2 id="widgets-ausgeblendet" className="m-0 text-[15px] font-semibold">
            Ausgeblendet
          </h2>
          <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0">
            {hidden.map((id) => (
              <li key={id}>
                <button
                  type="button"
                  onClick={() => onShow(id)}
                  aria-label={`${PROJECT_SIDEBAR_CARD_LABELS[id]} einblenden`}
                  className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-full border border-dashed border-grey-300 bg-transparent px-3 font-[inherit] text-sm text-foreground hover:bg-background-alt dark:border-grey-600"
                >
                  <PiPlus aria-hidden className="size-3.5" />
                  {PROJECT_SIDEBAR_CARD_LABELS[id]}
                </button>
              </li>
            ))}
          </ul>
          {hidden.some((id) => AI_CONTEXT_CARDS.has(id)) && (
            <p className="m-0 text-[13.5px] text-muted-foreground">
              Anweisungen, Gedächtnis, Rezepte und Notebooks wirken in Chats weiter, auch
              ausgeblendet.
            </p>
          )}
        </section>
      )}
    </div>
  );
}

function SortableWidget({
  id,
  onHide,
  children,
}: {
  id: ProjectSidebarCard;
  onHide: (id: ProjectSidebarCard) => void;
  children: ReactNode;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id });
  const name = PROJECT_SIDEBAR_CARD_LABELS[id];
  const tool =
    'grid size-8 cursor-pointer place-items-center rounded-full border-none bg-transparent text-muted-foreground hover:bg-background-alt focus-visible:outline-2 focus-visible:outline-primary-700';

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn('flex min-w-0 flex-col gap-1', isDragging && 'relative z-10 opacity-80')}
    >
      <div className="flex items-center justify-between px-1">
        <button
          type="button"
          ref={setActivatorNodeRef}
          {...attributes}
          {...listeners}
          aria-label={`${name} verschieben`}
          className={cn(tool, 'cursor-grab touch-none active:cursor-grabbing')}
        >
          <PiDotsSixVertical aria-hidden className="size-5" />
        </button>
        <button
          type="button"
          onClick={() => onHide(id)}
          aria-label={`${name} ausblenden`}
          title="Ausblenden"
          className={tool}
        >
          <PiEyeSlash aria-hidden className="size-[18px]" />
        </button>
      </div>
      {children}
    </li>
  );
}
