import {
  closestCenter,
  type CollisionDetection,
  DndContext,
  type DragEndEvent,
  type DragOverEvent,
  DragOverlay,
  MouseSensor,
  pointerWithin,
  TouchSensor,
  type UniqueIdentifier,
  useDroppable,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import {
  arrayMove,
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { type ProjectSidebarCard } from '@gruenerator/contracts';
import {
  isFixedWidget,
  placeWidget,
  PROJECT_SIDEBAR_CARD_LABELS,
  type ProjectWidgetLayout,
  removeWidget,
  type WidgetColumn,
} from '@gruenerator/shared/groups';
import {
  announce,
  cn,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  WidgetPlacementContext,
} from '@gruenerator/ui';
import { useReducedMotion } from 'motion/react';
import {
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from 'react';
import {
  PiArrowLeftBold,
  PiArrowRightBold,
  PiDotsThreeBold,
  PiMinusBold,
  PiPlusBold,
  PiSquaresFour,
} from 'react-icons/pi';

import { AddWidgetDialog } from './AddWidgetDialog';

import './widgetBoard.css';

const COLUMNS = ['main', 'side'] as const;
const COLUMN_LABEL: Record<WidgetColumn, string> = { main: 'Linke Spalte', side: 'Rechte Spalte' };
const EASING = 'cubic-bezier(0.2, 0.8, 0.2, 1)';
const MOVE_MS = 260;

const isColumn = (id: UniqueIdentifier): id is WidgetColumn => id === 'main' || id === 'side';
const columnOf = (layout: ProjectWidgetLayout, id: UniqueIdentifier): WidgetColumn | null =>
  isColumn(id) ? id : (COLUMNS.find((c) => (layout[c] as UniqueIdentifier[]).includes(id)) ?? null);

// Angesagt wird selbst (`announce`), mit Spalte und Platz; dnd-kit spricht Englisch.
const silent = () => undefined;
const SILENT = {
  announcements: {
    onDragStart: silent,
    onDragOver: silent,
    onDragEnd: silent,
    onDragCancel: silent,
  },
};

const PILL =
  'inline-flex h-11 cursor-pointer items-center gap-2 whitespace-nowrap rounded-full border-none px-4 font-[inherit] text-base font-bold';

// Der Pfeil sitzt innen, zur anderen Spalte hin, das Minus außen.
const CORNER_BUTTON =
  'absolute -top-4 grid size-11 cursor-pointer place-items-center rounded-full border-none bg-transparent p-0';

interface WidgetBoardProps {
  layout: ProjectWidgetLayout;
  render: (card: ProjectSidebarCard) => ReactNode;
  /** Nach jeder Änderung; null: die Person kann hier nichts speichern. */
  onChange: ((layout: ProjectWidgetLayout) => void) | null;
  /** Zurück zum Standard; null, wenn nichts angepasst ist. */
  onReset: (() => void) | null;
  /** Projekt-Admins: die eigene Anordnung für alle ohne eigene übernehmen. */
  onSaveAsDefault: ((layout: ProjectWidgetLayout) => void) | null;
}

/**
 * Die Widgets der Projektseite in zwei Spalten und der Modus, in dem man sie
 * umstellt. Ziehen geht mit Maus und Finger; mit der Tastatur verschieben die
 * Pfeiltasten auf dem Pfeil-Knopf. Schmal stehen die Spalten untereinander.
 */
export function WidgetBoard({
  layout,
  render,
  onChange,
  onReset,
  onSaveAsDefault,
}: WidgetBoardProps) {
  const [editing, setEditing] = useState(false);
  const [addTo, setAddTo] = useState<WidgetColumn | null>(null);
  const [drag, setDrag] = useState<{
    card: ProjectSidebarCard;
    layout: ProjectWidgetLayout;
  } | null>(null);
  const shown = drag?.layout ?? layout;
  const reducedMotion = useReducedMotion();
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 5 } })
  );

  // Nach dem Umstellen baut React die Karte in der anderen Spalte neu auf; der
  // Fokus folgt ihr. Der Selektor steht bis zum nächsten Rendern bereit.
  const rootRef = useRef<HTMLDivElement>(null);
  const focusNext = useRef<string | null>(null);
  useEffect(() => {
    if (!focusNext.current) return;
    // Beim Wechsel des Modus bleibt die Seite stehen, wo sie ist.
    rootRef.current
      ?.querySelector<HTMLElement>(focusNext.current)
      ?.focus({ preventScroll: focusNext.current === '[data-mode]' });
    focusNext.current = null;
  });

  const change = (next: ProjectWidgetLayout, card: ProjectSidebarCard) => {
    onChange?.(next);
    const column = columnOf(next, card);
    const name = PROJECT_SIDEBAR_CARD_LABELS[card];
    announce(
      column
        ? `${name}: ${COLUMN_LABEL[column]}, Platz ${next[column].indexOf(card) + 1} von ${next[column].length}.`
        : `${name} entfernt.`
    );
  };
  const move = (card: ProjectSidebarCard, column: WidgetColumn, index: number) => {
    focusNext.current = `[data-move="${card}"]`;
    const next = placeWidget(layout, card, column, index);
    if (next.main.join() !== layout.main.join() || next.side.join() !== layout.side.join()) {
      change(next, card);
    }
  };
  const remove = (card: ProjectSidebarCard) => {
    focusNext.current = `[data-add="${columnOf(layout, card) ?? 'side'}"]`;
    change(removeWidget(layout, card), card);
  };
  const add = (card: ProjectSidebarCard) => {
    if (!addTo) return;
    change(placeWidget(layout, card, addTo, layout[addTo].length), card);
    setAddTo(null);
  };

  // Eine Karte unter dem Zeiger schlägt ihre Spalte; im freien Teil einer Spalte
  // zählt die nächste Karte darin, in einer leeren die Spalte selbst.
  const collisionDetection: CollisionDetection = (args) => {
    const hits = pointerWithin(args);
    const card = hits.find((h) => !isColumn(h.id));
    if (card) return [card];
    const column = hits.find((h) => isColumn(h.id));
    if (!column) return closestCenter(args);
    const cards = args.droppableContainers.filter(
      (c) => !isColumn(c.id) && columnOf(shown, c.id) === column.id
    );
    return cards.length > 0 ? closestCenter({ ...args, droppableContainers: cards }) : [column];
  };
  const onDragOver = ({ active, over }: DragOverEvent) => {
    if (!over) return;
    setDrag((prev) => {
      if (!prev) return prev;
      const from = columnOf(prev.layout, active.id);
      const to = columnOf(prev.layout, over.id);
      if (!to || from === to) return prev;
      const list = prev.layout[to];
      let index = list.length;
      if (!isColumn(over.id)) {
        const rect = active.rect.current.translated;
        const below = !!rect && rect.top + rect.height / 2 > over.rect.top + over.rect.height / 2;
        index = (list as UniqueIdentifier[]).indexOf(over.id) + (below ? 1 : 0);
      }
      return { ...prev, layout: placeWidget(prev.layout, prev.card, to, index) };
    });
  };
  const onDragEnd = ({ over }: DragEndEvent) => {
    setDrag(null);
    if (!drag || !over) return;
    const { card } = drag;
    let next = drag.layout;
    const column = columnOf(next, card);
    if (column && !isColumn(over.id) && columnOf(next, over.id) === column) {
      const list = next[column];
      const to = (list as UniqueIdentifier[]).indexOf(over.id);
      next = { ...next, [column]: arrayMove(list, list.indexOf(card), to) };
    }
    if (next.main.join() !== layout.main.join() || next.side.join() !== layout.side.join()) {
      change(next, card);
    }
  };

  return (
    <div ref={rootRef} className="@container">
      <DndContext
        sensors={sensors}
        collisionDetection={collisionDetection}
        accessibility={SILENT}
        onDragStart={({ active }) => setDrag({ card: active.id as ProjectSidebarCard, layout })}
        onDragOver={onDragOver}
        onDragEnd={onDragEnd}
        onDragCancel={() => setDrag(null)}
      >
        <div
          className={cn(
            'mt-5 grid @min-[864px]:grid-cols-[minmax(480px,1fr)_360px]',
            // Im Modus mehr Luft: die Knöpfe ragen über die Karten hinaus.
            editing ? 'gap-8' : 'gap-6'
          )}
        >
          {COLUMNS.map((column) => (
            <Column key={column} column={column} cards={shown[column]} editing={editing}>
              {shown[column].map((card, i) => (
                <BoardWidget
                  key={card}
                  card={card}
                  column={column}
                  index={i}
                  editing={editing}
                  onMove={move}
                  onRemove={remove}
                >
                  {render(card)}
                </BoardWidget>
              ))}
              {editing && (
                <button
                  type="button"
                  data-add={column}
                  onClick={() => setAddTo(column)}
                  aria-label={`Widget hinzufügen, ${COLUMN_LABEL[column]}`}
                  className="flex min-h-16 cursor-pointer items-center justify-center gap-2 rounded-widget border-2 border-dashed border-secondary-300 bg-transparent font-[inherit] text-base font-bold text-secondary-700 hover:bg-secondary-50 dark:border-secondary-700 dark:text-secondary-300 dark:hover:bg-secondary-900/40"
                >
                  <PiPlusBold aria-hidden className="size-4" />
                  Widget hinzufügen
                </button>
              )}
              {onChange && !editing && column === 'side' && (
                <button
                  type="button"
                  data-mode
                  data-tour="project-customize"
                  onClick={() => {
                    focusNext.current = '[data-mode]';
                    setEditing(true);
                  }}
                  className={cn(
                    PILL,
                    'self-center bg-transparent text-widget font-normal text-muted-foreground hover:bg-background-alt hover:text-foreground'
                  )}
                >
                  <PiSquaresFour aria-hidden className="size-4" />
                  Widgets anpassen
                </button>
              )}
            </Column>
          ))}
        </div>
        <DragOverlay dropAnimation={reducedMotion ? null : { duration: MOVE_MS, easing: EASING }}>
          {drag && (
            <div
              aria-hidden
              inert
              className="cursor-grabbing drop-shadow-[0_14px_22px_rgba(0,0,0,0.18)]"
            >
              <WidgetPlacementContext value={columnOf(shown, drag.card) ?? 'side'}>
                {render(drag.card)}
              </WidgetPlacementContext>
            </div>
          )}
        </DragOverlay>
      </DndContext>
      {editing && (
        // Klebt am unteren Rand, damit „Fertig“ beim Scrollen erreichbar bleibt.
        <div
          role="group"
          aria-label="Widgets anpassen"
          className="sticky bottom-6 z-10 mx-auto mt-8 flex w-fit items-center gap-1 rounded-full border border-solid border-grey-200 bg-card py-1.5 pr-1.5 pl-5 shadow-lg dark:border-grey-700"
        >
          <span className="mr-2 whitespace-nowrap text-muted-foreground">
            Zum Verschieben ziehen
          </span>
          {(onSaveAsDefault || onReset) && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  data-options
                  aria-label="Weitere Optionen"
                  className="grid size-11 cursor-pointer place-items-center rounded-full border-none bg-transparent p-0 text-muted-foreground hover:bg-background-alt hover:text-foreground"
                >
                  <PiDotsThreeBold aria-hidden className="size-5" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                side="top"
                align="end"
                sideOffset={10}
                onCloseAutoFocus={(e) => {
                  // Nach dem Zurücksetzen kann das Menü samt Knopf weg sein.
                  if (rootRef.current?.querySelector('[data-options]')) return;
                  e.preventDefault();
                  rootRef.current?.querySelector<HTMLElement>('[data-mode]')?.focus();
                }}
              >
                {onSaveAsDefault && (
                  <DropdownMenuItem onSelect={() => onSaveAsDefault(layout)}>
                    Als Standard fürs Projekt speichern
                  </DropdownMenuItem>
                )}
                {onReset && (
                  <DropdownMenuItem onSelect={onReset}>Standard wiederherstellen</DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
          <button
            type="button"
            data-mode
            onClick={() => {
              focusNext.current = '[data-mode]';
              setEditing(false);
            }}
            className={cn(PILL, 'bg-secondary-600 text-white hover:bg-secondary-700')}
          >
            Fertig
          </button>
        </div>
      )}
      <AddWidgetDialog
        open={addTo !== null}
        onOpenChange={(open) => !open && setAddTo(null)}
        cards={layout.removed}
        onAdd={add}
      />
    </div>
  );
}

/** Eine Spalte als Ablageziel, auch leer und auch unterhalb der letzten Karte. */
function Column({
  column,
  cards,
  editing,
  children,
}: {
  column: WidgetColumn;
  cards: ProjectSidebarCard[];
  editing: boolean;
  children: ReactNode;
}) {
  const { setNodeRef } = useDroppable({ id: column, disabled: !editing });
  return (
    <SortableContext items={cards} strategy={verticalListSortingStrategy}>
      <section
        ref={setNodeRef}
        aria-label={COLUMN_LABEL[column]}
        className={cn('flex min-w-0 flex-col', editing ? 'gap-8' : 'gap-6')}
      >
        <WidgetPlacementContext value={column}>{children}</WidgetPlacementContext>
      </section>
    </SortableContext>
  );
}

function BoardWidget({
  card,
  column,
  index,
  editing,
  onMove,
  onRemove,
  children,
}: {
  card: ProjectSidebarCard;
  column: WidgetColumn;
  index: number;
  editing: boolean;
  onMove: (card: ProjectSidebarCard, column: WidgetColumn, index: number) => void;
  onRemove: (card: ProjectSidebarCard) => void;
  children: ReactNode;
}) {
  // `attributes` (role=button, tabIndex) bleiben weg: die Karte enthält Knöpfe,
  // und die Tastatur verschiebt über den Pfeilknopf.
  const { listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: card,
    disabled: !editing,
    transition: { duration: MOVE_MS, easing: EASING },
  });
  const name = PROJECT_SIDEBAR_CARD_LABELS[card];
  const other: WidgetColumn = column === 'main' ? 'side' : 'main';
  const onKeyDown = (e: KeyboardEvent) => {
    const to = {
      ArrowUp: [column, index - 1],
      ArrowDown: [column, index + 1],
      ArrowLeft: ['main', index],
      ArrowRight: ['side', index],
    }[e.key] as [WidgetColumn, number] | undefined;
    if (!to) return;
    e.preventDefault();
    onMove(card, to[0], to[1]);
  };
  return (
    <div
      ref={setNodeRef}
      data-tour={`project-widget-${card}`}
      {...(editing && listeners)}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn(
        'relative motion-reduce:transition-none!',
        // Ein Widget ohne Inhalt (lädt noch) belegt sonst einen Abstand der Spalte.
        !editing && 'has-[>div>div:empty]:hidden',
        editing && 'cursor-grab touch-manipulation select-none [-webkit-touch-callout:none]',
        isDragging && 'opacity-0'
      )}
    >
      <div
        className={cn('relative', editing && !isDragging && 'project-widget-wiggle')}
        style={
          {
            '--wiggle-angle': column === 'main' ? '0.1deg' : '0.3deg',
            // Versetzt, damit die Karten nicht im Gleichschritt wackeln.
            animationDuration: `${0.4 + (index % 3) * 0.03}s`,
            animationDelay: `${-(index * 0.09 + (column === 'side' ? 0.05 : 0))}s`,
          } as CSSProperties
        }
      >
        <div inert={editing}>{children}</div>
        {editing && (
          <>
            {!isFixedWidget(card) && (
              <button
                type="button"
                onClick={() => onRemove(card)}
                aria-label={`${name} entfernen`}
                className={cn(CORNER_BUTTON, column === 'main' ? '-left-3.5' : '-right-3.5')}
              >
                <span className="grid size-[30px] place-items-center rounded-full bg-grey-600 text-white shadow-md">
                  <PiMinusBold aria-hidden className="size-4" />
                </span>
              </button>
            )}
            <button
              type="button"
              data-move={card}
              onClick={() => onMove(card, other, index)}
              onKeyDown={onKeyDown}
              aria-label={`${name} nach ${other === 'side' ? 'rechts' : 'links'} verschieben`}
              className={cn(CORNER_BUTTON, column === 'main' ? '-right-3.5' : '-left-3.5')}
            >
              <span className="grid size-[30px] place-items-center rounded-full border border-grey-200 bg-card text-muted-foreground shadow-md dark:border-grey-700">
                {other === 'side' ? (
                  <PiArrowRightBold aria-hidden className="size-4" />
                ) : (
                  <PiArrowLeftBold aria-hidden className="size-4" />
                )}
              </span>
            </button>
          </>
        )}
      </div>
    </div>
  );
}
