import {
  type Announcements,
  closestCenter,
  DndContext,
  type DragEndEvent,
  type DragOverEvent,
  KeyboardSensor,
  MouseSensor,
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
import {
  AI_CONTEXT_CARDS,
  PROJECT_SIDEBAR_CARD_LABELS,
  type ProjectWidgetLayout,
} from '@gruenerator/shared/groups';
import { cn, Switch } from '@gruenerator/ui';
import { type ReactNode, type SyntheticEvent, useId, useState } from 'react';
import { type IconType } from 'react-icons';
import {
  PiBookOpen,
  PiArrowLineLeft,
  PiArrowLineRight,
  PiBrain,
  PiChatsCircle,
  PiPulse,
  PiCaretDown,
  PiCaretUp,
  PiClockCounterClockwise,
  PiCloud,
  PiDotsSixVertical,
  PiFiles,
  PiKanban,
  PiLink,
  PiNotebook,
  PiSlidersHorizontal,
  PiUsers,
} from 'react-icons/pi';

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
  aktivitaet: PiPulse,
  chats: PiChatsCircle,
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
  aktivitaet: 'Was zuletzt im Projekt passiert ist',
  chats: 'Die letzten Chats im Projekt',
};

interface ProjectWidgetsPaneProps extends ProjectWidgetLayout {
  onChange: (layout: ProjectWidgetLayout) => void;
  /** null: nichts angepasst, also nichts zurückzusetzen. */
  onReset: (() => void) | null;
}

const label = (id: UniqueIdentifier) =>
  id === 'main' || id === 'side'
    ? { main: 'Hauptbereich', side: 'Seitenleiste' }[id]
    : (PROJECT_SIDEBAR_CARD_LABELS[id as ProjectSidebarCard] ?? '');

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

type Column = 'main' | 'side';
const COLUMN_TITLES: Record<Column, string> = { main: 'Hauptbereich', side: 'Seitenleiste' };
const isColumn = (id: UniqueIdentifier): id is Column => id === 'main' || id === 'side';

/**
 * Einstellungen „Widgets": zwei Listen, Hauptbereich (breit, links) und
 * Seitenleiste (rechts), je in ihrer Reihenfolge und mit Schalter fürs
 * Anzeigen. Ziehen sortiert und verschiebt zwischen den Listen; Pfeile und
 * Spaltenknopf tun dasselbe ohne Ziehen (WCAG 2.5.7). Gespeichert wird beim
 * Ablegen, nicht bei jedem Zwischenstand.
 * Anweisungen, Kontext und Rezepte stehen fest und tauchen hier nicht auf.
 */
export function ProjectWidgetsPane({
  main,
  side,
  hidden,
  onChange,
  onReset,
}: ProjectWidgetsPaneProps) {
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );
  const saved: Record<Column, ProjectSidebarCard[]> = { main, side };
  // Während des Ziehens die lokale Fassung, sonst die gespeicherte.
  const [dragging, setDragging] = useState<Record<Column, ProjectSidebarCard[]> | null>(null);
  const columns = dragging ?? saved;
  const columnOf = (cols: Record<Column, ProjectSidebarCard[]>, id: UniqueIdentifier) =>
    isColumn(id)
      ? id
      : cols.main.includes(id as ProjectSidebarCard)
        ? 'main'
        : cols.side.includes(id as ProjectSidebarCard)
          ? 'side'
          : null;

  const update = (next: Partial<ProjectWidgetLayout>) => onChange({ main, side, hidden, ...next });
  const reorder = (column: Column, from: number, to: number) => {
    const list = saved[column];
    if (to < 0 || to >= list.length || from === to) return;
    update({ [column]: arrayMove(list, from, to) });
  };
  const toggle = (card: ProjectSidebarCard, show: boolean) =>
    update({ hidden: show ? hidden.filter((c) => c !== card) : [...hidden, card] });
  const switchColumn = (card: ProjectSidebarCard) =>
    main.includes(card)
      ? update({ main: main.filter((c) => c !== card), side: [...side, card] })
      : update({ main: [...main, card], side: side.filter((c) => c !== card) });

  // Über die andere Liste gezogen: das Widget wechselt schon beim Ziehen hinüber.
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
      return {
        ...cols,
        [from]: cols[from].filter((c) => c !== card),
        [to]: [...target.slice(0, at), card, ...target.slice(at)],
      };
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
    if (next.main.join() !== main.join() || next.side.join() !== side.join()) {
      update({ main: next.main, side: next.side });
    }
  };
  const hiddenAi = [...main, ...side]
    .filter((c) => hidden.includes(c) && AI_CONTEXT_CARDS.has(c))
    .map((c) => PROJECT_SIDEBAR_CARD_LABELS[c]);

  return (
    <div className="flex flex-col gap-md">
      <div className="flex flex-wrap items-center gap-x-md gap-y-xs text-[13.5px] text-muted-foreground">
        <span className="min-w-0 flex-1">
          Der Hauptbereich steht breit unter dem Chat, die Seitenleiste rechts unter Anweisungen,
          Kontext und Rezepten. Ziehen sortiert.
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
        collisionDetection={closestCenter}
        onDragStart={() => setDragging(saved)}
        onDragOver={onDragOver}
        onDragEnd={onDragEnd}
        onDragCancel={() => setDragging(null)}
        accessibility={{ announcements, screenReaderInstructions }}
      >
        {(['main', 'side'] as const).map((column) => (
          <section key={column} aria-label={COLUMN_TITLES[column]} className="flex flex-col">
            <h3 className="m-0 pb-1 text-[13px] font-bold text-muted-foreground">
              {COLUMN_TITLES[column]}
            </h3>
            <SortableContext items={columns[column]} strategy={verticalListSortingStrategy}>
              <DropList column={column}>
                {columns[column].map((card, i) => (
                  <WidgetRow
                    key={card}
                    card={card}
                    column={column}
                    shown={!hidden.includes(card)}
                    onToggle={toggle}
                    onSwitchColumn={switchColumn}
                    onUp={i > 0 ? () => reorder(column, i, i - 1) : null}
                    onDown={i < columns[column].length - 1 ? () => reorder(column, i, i + 1) : null}
                  />
                ))}
                {columns[column].length === 0 && (
                  <li className="border-t border-grey-200 py-[11px] text-[13.5px] text-muted-foreground dark:border-grey-700">
                    Hierher ziehen.
                  </li>
                )}
              </DropList>
            </SortableContext>
          </section>
        ))}
      </DndContext>

      {hiddenAi.length > 0 && (
        <p className="m-0 border-t border-grey-200 pt-[11px] text-[13px] text-muted-foreground dark:border-grey-700">
          {hiddenAi.join(' und ')} {hiddenAi.length > 1 ? 'wirken' : 'wirkt'} in Chats weiter, auch
          wenn {hiddenAi.length > 1 ? 'sie ausgeblendet sind' : 'es ausgeblendet ist'}.
        </p>
      )}
    </div>
  );
}

/** Eine Liste als Ablageziel — auch leer, damit man etwas hineinziehen kann. */
function DropList({ column, children }: { column: Column; children: ReactNode }) {
  const { setNodeRef, isOver, active } = useDroppable({ id: column });
  return (
    <ul
      ref={setNodeRef}
      className={cn(
        '-mx-2 m-0 flex min-h-[48px] list-none flex-col rounded-[12px] px-2 outline-2 transition-[outline-color]',
        active ? 'outline-dashed outline-grey-300 dark:outline-grey-600' : 'outline-transparent',
        isOver && 'outline-solid outline-primary-400 dark:outline-primary-600'
      )}
    >
      {children}
    </ul>
  );
}

/** Aus Knöpfen und Schaltern heraus wird nicht gezogen (außer am Griff). */
const fromControl = (e: SyntheticEvent) =>
  e.target instanceof Element &&
  !!e.target.closest('input, textarea, select, button:not([data-grip])');

const ARROW =
  'grid size-7 shrink-0 cursor-pointer place-items-center rounded-md border-none bg-transparent text-muted-foreground hover:bg-background-alt disabled:invisible';

function WidgetRow({
  card,
  column,
  shown,
  onToggle,
  onSwitchColumn,
  onUp,
  onDown,
}: {
  card: ProjectSidebarCard;
  column: Column;
  shown: boolean;
  onToggle: (card: ProjectSidebarCard, show: boolean) => void;
  onSwitchColumn: (card: ProjectSidebarCard) => void;
  onUp: (() => void) | null;
  onDown: (() => void) | null;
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
  const switchId = useId();
  const Icon = WIDGET_ICONS[card];
  const name = PROJECT_SIDEBAR_CARD_LABELS[card];
  // Maus und Touch greifen die ganze Zeile; die Tastatur nimmt den Griff.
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
        // Zeilen wie die übrigen Einstellungen: Trennlinie oben, kein Kasten.
        'group/row flex cursor-grab select-none items-center gap-2.5 border-t border-grey-200 bg-background py-[9px] dark:border-grey-700',
        isDragging && 'relative z-10 cursor-grabbing rounded-[12px] shadow-lg'
      )}
    >
      <button
        type="button"
        data-grip
        ref={setActivatorNodeRef}
        {...attributes}
        onKeyDown={onKeyDown}
        aria-label={`${name} verschieben`}
        className="-ml-1 grid h-8 w-5 shrink-0 cursor-grab place-items-center rounded-md border-none bg-transparent text-muted-foreground focus-visible:outline-2 focus-visible:outline-primary-700"
      >
        <PiDotsSixVertical aria-hidden className="size-5" />
      </button>
      <Icon aria-hidden className="size-5 shrink-0 text-primary-600 dark:text-primary-400" />
      <span className="min-w-0 flex-1">
        <label htmlFor={switchId} className="block truncate text-[15px] font-bold">
          {name}
        </label>
        <span className="mt-0.5 block truncate text-[13.5px] text-muted-foreground">
          {WIDGET_DESCRIPTIONS[card]}
        </span>
      </span>
      <span className="flex shrink-0 transition-opacity focus-within:opacity-100 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover/row:opacity-100">
        <button
          type="button"
          onClick={onUp ?? undefined}
          disabled={!onUp}
          aria-label={`${name} nach oben`}
          className={ARROW}
        >
          <PiCaretUp aria-hidden />
        </button>
        <button
          type="button"
          onClick={onDown ?? undefined}
          disabled={!onDown}
          aria-label={`${name} nach unten`}
          className={ARROW}
        >
          <PiCaretDown aria-hidden />
        </button>
        <button
          type="button"
          onClick={() => onSwitchColumn(card)}
          aria-label={
            column === 'main' ? `${name} in die Seitenleiste` : `${name} in den Hauptbereich`
          }
          title={column === 'main' ? 'In die Seitenleiste' : 'In den Hauptbereich'}
          className={ARROW}
        >
          {column === 'main' ? <PiArrowLineRight aria-hidden /> : <PiArrowLineLeft aria-hidden />}
        </button>
      </span>
      <Switch id={switchId} checked={shown} onCheckedChange={(v) => onToggle(card, v)} />
    </li>
  );
}
