import {
  type Announcements,
  closestCorners,
  type CollisionDetection,
  DndContext,
  type DragEndEvent,
  type DragOverEvent,
  KeyboardSensor,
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
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { type ProjectSidebarCard } from '@gruenerator/contracts';
import { cn } from '@gruenerator/ui';
import { memo, type SyntheticEvent, useCallback, useState } from 'react';
import { type IconType } from 'react-icons';
import {
  PiBookOpen,
  PiBrain,
  PiClockCounterClockwise,
  PiCloud,
  PiDotsSixVertical,
  PiFiles,
  PiKanban,
  PiLink,
  PiMinusCircle,
  PiNotebook,
  PiPlus,
  PiSlidersHorizontal,
  PiUsers,
} from 'react-icons/pi';

import { AI_CONTEXT_CARDS, PROJECT_SIDEBAR_CARD_LABELS } from './ProjectCardMenu';

/** Dieselben Symbole wie im Kopf der Widgets. */
const WIDGET_ICONS: Record<ProjectSidebarCard, IconType> = {
  anweisungen: PiSlidersHorizontal,
  gedaechtnis: PiBrain,
  wiederkehrend: PiClockCounterClockwise,
  rezepte: PiNotebook,
  notebooks: PiBookOpen,
  aufgaben: PiKanban,
  inhalte: PiFiles,
  cloud: PiCloud,
  links: PiLink,
  mitglieder: PiUsers,
};

/** Eine Zeile, wozu das Widget da ist. */
const WIDGET_DESCRIPTIONS: Record<ProjectSidebarCard, string> = {
  anweisungen: 'Ton, Zielgruppe oder Schwerpunkt für alle Chats',
  gedaechtnis: 'Was sich Chats hier für dich merken',
  wiederkehrend: 'Aufträge, die der Grünerator regelmäßig erledigt',
  rezepte: 'Textregeln, die jeder Chat hier nutzt',
  notebooks: 'Wissen, in dem Chats hier suchen',
  aufgaben: 'Was im verknüpften Board fällig ist',
  inhalte: 'Dateien und Docs, die Chats hier nutzen',
  cloud: 'Nextcloud oder Google Drive, bleibt aktuell',
  links: 'Wichtige Links für alle im Projekt',
  mitglieder: 'Wer im Projekt ist',
};

type Column = 'seitenleiste' | 'weitere';
type Columns = Record<Column, ProjectSidebarCard[]>;

const COLUMN_TITLES: Record<Column, string> = {
  seitenleiste: 'In der Seitenleiste',
  weitere: 'Weitere Widgets',
};

export interface ProjectWidgetLayout {
  /** In der Seitenleiste, in dieser Reihenfolge. */
  visible: ProjectSidebarCard[];
  /** Verfügbar, aber nicht in der Seitenleiste. */
  hidden: ProjectSidebarCard[];
}

interface ProjectWidgetsPaneProps extends ProjectWidgetLayout {
  onChange: (layout: ProjectWidgetLayout) => void;
  /** null: nichts angepasst, also nichts zurückzusetzen. */
  onReset: (() => void) | null;
}

const isColumn = (id: UniqueIdentifier): id is Column => id === 'seitenleiste' || id === 'weitere';
const label = (id: UniqueIdentifier) =>
  isColumn(id) ? COLUMN_TITLES[id] : (PROJECT_SIDEBAR_CARD_LABELS[id as ProjectSidebarCard] ?? '');

/**
 * Was unter dem Zeiger liegt, gewinnt — eine Kachel vor ihrer Liste. Nur ohne
 * Zeiger (Tastatur) oder neben den Listen zählt die nächste Ecke. Mit
 * `closestCorners` allein lag beim Ziehen innerhalb der linken Liste oft die
 * rechte Liste näher, und das Widget sprang hinüber.
 */
const collisionDetection: CollisionDetection = (args) => {
  const under = pointerWithin(args);
  if (under.length > 0) {
    const tiles = under.filter((c) => !isColumn(c.id));
    return tiles.length > 0 ? tiles : under;
  }
  return closestCorners(args);
};

// dnd-kit spricht von Haus aus Englisch.
const announcements: Announcements = {
  onDragStart: ({ active }) => `${label(active.id)} aufgenommen.`,
  onDragOver: ({ active, over }) =>
    over ? `${label(active.id)} über ${label(over.id)}.` : undefined,
  onDragEnd: ({ active, over }) =>
    over ? `${label(active.id)} abgelegt.` : `${label(active.id)} zurückgelegt.`,
  onDragCancel: ({ active }) => `Verschieben abgebrochen, ${label(active.id)} bleibt, wo es war.`,
};
const screenReaderInstructions = {
  draggable:
    'Leertaste nimmt das Widget auf. Pfeiltasten verschieben es, auch in die andere Liste. Leertaste legt es ab, Escape bricht ab.',
};

/**
 * Reiter „Widgets“: links, was in der Seitenleiste steht, rechts, was dazukommen
 * kann. Ziehen sortiert und verschiebt zwischen beiden Listen; „Hinzufügen“ und
 * „Entfernen“ tun dasselbe ohne Ziehen (WCAG 2.5.7). Gespeichert wird beim
 * Ablegen, nicht bei jedem Zwischenstand.
 */
export function ProjectWidgetsPane({
  visible,
  hidden,
  onChange,
  onReset,
}: ProjectWidgetsPaneProps) {
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );
  // Während des Ziehens die lokale Fassung, sonst die gespeicherte.
  const [dragging, setDragging] = useState<Columns | null>(null);
  const saved: Columns = { seitenleiste: visible, weitere: hidden };
  const columns = dragging ?? saved;

  const columnOf = (cols: Columns, id: UniqueIdentifier): Column | null => {
    if (isColumn(id)) return id;
    if (cols.seitenleiste.includes(id as ProjectSidebarCard)) return 'seitenleiste';
    if (cols.weitere.includes(id as ProjectSidebarCard)) return 'weitere';
    return null;
  };

  const commit = (cols: Columns) => onChange({ visible: cols.seitenleiste, hidden: cols.weitere });

  // Hängt nur am gespeicherten Stand, nicht am Ziehen: so bleibt die Funktion
  // während eines Zugs dieselbe und die Kacheln müssen ihren Inhalt nicht neu bauen.
  const move = useCallback(
    (card: ProjectSidebarCard, to: Column) => {
      const from: Column = to === 'seitenleiste' ? 'weitere' : 'seitenleiste';
      const cols: Columns = { seitenleiste: visible, weitere: hidden };
      onChange({
        visible:
          to === 'seitenleiste'
            ? [...cols.seitenleiste, card]
            : cols.seitenleiste.filter((c) => c !== card),
        hidden:
          from === 'weitere' ? cols.weitere.filter((c) => c !== card) : [...cols.weitere, card],
      });
    },
    [visible, hidden, onChange]
  );

  const onDragOver = ({ active, over }: DragOverEvent) => {
    if (!over) return;
    setDragging((prev) => {
      const cols = prev ?? saved;
      const from = columnOf(cols, active.id);
      const to = columnOf(cols, over.id);
      if (!from || !to || from === to) return prev;
      const card = active.id as ProjectSidebarCard;
      const target = cols[to];
      const at = isColumn(over.id) ? target.length : target.indexOf(over.id as ProjectSidebarCard);
      const next = { ...cols };
      next[from] = cols[from].filter((c) => c !== card);
      next[to] = [...target.slice(0, at), card, ...target.slice(at)];
      return next;
    });
  };

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    const cols = dragging ?? saved;
    setDragging(null);
    if (!over) return;
    const column = columnOf(cols, active.id);
    let next = cols;
    if (column && !isColumn(over.id) && column === columnOf(cols, over.id)) {
      const list = cols[column];
      const from = list.indexOf(active.id as ProjectSidebarCard);
      const to = list.indexOf(over.id as ProjectSidebarCard);
      if (from !== to) next = { ...cols, [column]: arrayMove(list, from, to) };
    }
    const changed =
      next.seitenleiste.join() !== visible.join() || next.weitere.join() !== hidden.join();
    if (changed) commit(next);
  };

  return (
    <div className="flex flex-col gap-md">
      <div className="flex flex-wrap items-center gap-x-md gap-y-xs text-[13.5px] text-muted-foreground">
        <span className="min-w-0 flex-1">
          Ziehen sortiert die Seitenleiste der Übersicht. Zwischen den Listen ziehen nimmt ein
          Widget auf oder heraus.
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

      <DndContext
        sensors={sensors}
        collisionDetection={collisionDetection}
        onDragStart={() => setDragging(saved)}
        onDragOver={onDragOver}
        onDragEnd={onDragEnd}
        onDragCancel={() => setDragging(null)}
        accessibility={{ announcements, screenReaderInstructions }}
      >
        <div className="grid items-start gap-lg md:grid-cols-2">
          {(['seitenleiste', 'weitere'] as const).map((column) => (
            <WidgetColumn key={column} column={column} cards={columns[column]} onMove={move} />
          ))}
        </div>
      </DndContext>
    </div>
  );
}

function WidgetColumn({
  column,
  cards,
  onMove,
}: {
  column: Column;
  cards: ProjectSidebarCard[];
  onMove: (card: ProjectSidebarCard, to: Column) => void;
}) {
  const { setNodeRef, isOver, active } = useDroppable({ id: column });
  const titleId = `widgets-${column}`;
  const showAiNote = column === 'weitere' && cards.some((c) => AI_CONTEXT_CARDS.has(c));

  return (
    <section
      aria-labelledby={titleId}
      className={cn(
        // Wie die Widgets in der Seitenleiste; als Ablageziel erst beim Ziehen markiert.
        'flex flex-col gap-2 rounded-[20px] bg-card px-md py-sm shadow-sm outline-2 outline-offset-2 transition-[outline-color]',
        active ? 'outline-dashed outline-grey-300 dark:outline-grey-600' : 'outline-transparent',
        isOver && 'outline-solid outline-primary-400 dark:outline-primary-600'
      )}
    >
      <h2 id={titleId} className="m-0 py-1 text-[15px] font-semibold">
        {COLUMN_TITLES[column]}
        <span className="ml-1.5 text-[13px] font-normal text-muted-foreground">{cards.length}</span>
      </h2>
      <SortableContext items={cards} strategy={verticalListSortingStrategy}>
        <ul ref={setNodeRef} className="-mx-2 m-0 flex min-h-[64px] list-none flex-col gap-0.5 p-0">
          {cards.map((card) => (
            <WidgetTile key={card} card={card} column={column} onMove={onMove} />
          ))}
          {cards.length === 0 && (
            <li className="grid min-h-[64px] place-items-center rounded-[12px] text-sm text-muted-foreground">
              {column === 'seitenleiste'
                ? 'Hierher ziehen, was in die Seitenleiste soll.'
                : 'Alle Widgets stehen in der Seitenleiste.'}
            </li>
          )}
        </ul>
      </SortableContext>
      {showAiNote && (
        <p className="m-0 pb-1 text-[13px] text-muted-foreground">
          Anweisungen, Gedächtnis, Rezepte und Notebooks wirken in Chats weiter, auch wenn sie hier
          stehen.
        </p>
      )}
    </section>
  );
}

/** Aus Knöpfen und Feldern heraus wird nicht gezogen (außer am Griff). */
const fromControl = (e: SyntheticEvent) =>
  e.target instanceof Element &&
  !!e.target.closest('input, textarea, select, button:not([data-grip])');

function WidgetTile({
  card,
  column,
  onMove,
}: {
  card: ProjectSidebarCard;
  column: Column;
  onMove: (card: ProjectSidebarCard, to: Column) => void;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: card });
  const name = PROJECT_SIDEBAR_CARD_LABELS[card];
  // Maus und Touch greifen die ganze Kachel; die Tastatur nimmt den Griff.
  const { onKeyDown, ...pointer } = (listeners ?? {}) as Record<
    string,
    ((e: SyntheticEvent) => void) | undefined
  >;
  const pointerHandlers = Object.fromEntries(
    Object.entries(pointer).map(([event, handler]) => [
      event,
      (e: SyntheticEvent) => {
        if (!fromControl(e)) handler?.(e);
      },
    ])
  );
  return (
    <li
      ref={setNodeRef}
      {...pointerHandlers}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn(
        // Zeilen wie in den Listen der Widgets; erst die gezogene hebt sich ab.
        'group/tile flex cursor-grab select-none items-center gap-3 rounded-[12px] py-2.5 pr-2 pl-0.5 transition-colors hover:bg-background-alt',
        isDragging && 'relative z-10 cursor-grabbing bg-card shadow-lg hover:bg-card'
      )}
    >
      <button
        type="button"
        data-grip
        ref={setActivatorNodeRef}
        {...attributes}
        onKeyDown={onKeyDown}
        aria-label={`${name} verschieben`}
        className="-mr-1 grid h-8 w-6 shrink-0 cursor-grab place-items-center rounded-md border-none bg-transparent text-muted-foreground transition-opacity focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-primary-700 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover/tile:opacity-100"
      >
        <PiDotsSixVertical aria-hidden className="size-5" />
      </button>
      <TileBody card={card} inSidebar={column === 'seitenleiste'} onMove={onMove} />
    </li>
  );
}

/**
 * Der feste Teil einer Kachel. dnd-kit rendert jede ziehbare Kachel bei jeder
 * Mausbewegung neu (sie hört auf die Position des gezogenen Elements); gemerkt
 * baut nur die Hülle mit der Verschiebung neu, nicht Symbol, Text und Knopf.
 */
const TileBody = memo(function TileBody({
  card,
  inSidebar,
  onMove,
}: {
  card: ProjectSidebarCard;
  inSidebar: boolean;
  onMove: (card: ProjectSidebarCard, to: Column) => void;
}) {
  const Icon = WIDGET_ICONS[card];
  const name = PROJECT_SIDEBAR_CARD_LABELS[card];
  return (
    <>
      <span
        aria-hidden
        className="grid size-9 shrink-0 place-items-center rounded-full bg-primary-50 text-primary-700 dark:bg-primary-900/40 dark:text-primary-300"
      >
        <Icon className="size-[18px]" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] font-semibold">{name}</span>
        <span className="mt-0.5 block truncate text-[13px] text-muted-foreground">
          {WIDGET_DESCRIPTIONS[card]}
        </span>
      </span>
      {inSidebar ? (
        <button
          type="button"
          onClick={() => onMove(card, 'weitere')}
          aria-label={`${name} aus der Seitenleiste nehmen`}
          title="Aus der Seitenleiste nehmen"
          className="grid size-8 shrink-0 cursor-pointer place-items-center rounded-full border-none bg-transparent text-muted-foreground hover:bg-background-alt"
        >
          <PiMinusCircle aria-hidden className="size-[18px]" />
        </button>
      ) : (
        <button
          type="button"
          onClick={() => onMove(card, 'seitenleiste')}
          aria-label={`${name} zur Seitenleiste hinzufügen`}
          className="inline-flex min-h-[32px] shrink-0 cursor-pointer items-center gap-1 rounded-full border border-grey-200 bg-transparent px-2.5 font-[inherit] text-[13px] font-semibold text-foreground hover:bg-background-alt dark:border-grey-700"
        >
          <PiPlus aria-hidden className="size-3.5" />
          Hinzufügen
        </button>
      )}
    </>
  );
});
