import {
  type Announcements,
  closestCenter,
  DndContext,
  type DragEndEvent,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  type UniqueIdentifier,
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
import { cn, Switch } from '@gruenerator/ui';
import { type SyntheticEvent, useId } from 'react';
import { type IconType } from 'react-icons';
import {
  PiBookOpen,
  PiBrain,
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

import {
  AI_CONTEXT_CARDS,
  PROJECT_SIDEBAR_CARD_LABELS,
  type ProjectWidgetLayout,
} from './widgetLayout';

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

interface ProjectWidgetsPaneProps extends ProjectWidgetLayout {
  onChange: (layout: ProjectWidgetLayout) => void;
  /** null: nichts angepasst, also nichts zurückzusetzen. */
  onReset: (() => void) | null;
}

const label = (id: UniqueIdentifier) => PROJECT_SIDEBAR_CARD_LABELS[id as ProjectSidebarCard] ?? '';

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
    'Leertaste nimmt das Widget auf. Pfeiltasten verschieben es. Leertaste legt es ab, Escape bricht ab.',
};

/**
 * Einstellungen „Widgets": alle Widgets des Projekts in ihrer Reihenfolge, je
 * mit Schalter fürs Anzeigen. Ziehen sortiert; die Pfeile tun dasselbe ohne
 * Ziehen (WCAG 2.5.7). Anweisungen, Kontext und Rezepte stehen fest und
 * tauchen hier nicht auf.
 */
export function ProjectWidgetsPane({ order, hidden, onChange, onReset }: ProjectWidgetsPaneProps) {
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const reorder = (from: number, to: number) => {
    if (to < 0 || to >= order.length || from === to) return;
    onChange({ order: arrayMove(order, from, to), hidden });
  };
  const toggle = (card: ProjectSidebarCard, show: boolean) =>
    onChange({
      order,
      hidden: show ? hidden.filter((c) => c !== card) : [...hidden, card],
    });
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over) return;
    reorder(
      order.indexOf(active.id as ProjectSidebarCard),
      order.indexOf(over.id as ProjectSidebarCard)
    );
  };
  const hiddenAi = order.some((c) => hidden.includes(c) && AI_CONTEXT_CARDS.has(c));

  return (
    <div className="flex flex-col">
      <div className="flex flex-wrap items-center gap-x-md gap-y-xs pb-[11px] text-[13.5px] text-muted-foreground">
        <span className="min-w-0 flex-1">
          Was in der Übersicht unter Anweisungen, Kontext und Rezepten steht. Ziehen sortiert.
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
        onDragEnd={onDragEnd}
        accessibility={{ announcements, screenReaderInstructions }}
      >
        <SortableContext items={order} strategy={verticalListSortingStrategy}>
          <ul className="m-0 flex list-none flex-col p-0">
            {order.map((card, i) => (
              <WidgetRow
                key={card}
                card={card}
                shown={!hidden.includes(card)}
                onToggle={toggle}
                onUp={i > 0 ? () => reorder(i, i - 1) : null}
                onDown={i < order.length - 1 ? () => reorder(i, i + 1) : null}
              />
            ))}
          </ul>
        </SortableContext>
      </DndContext>

      {hiddenAi && (
        <p className="m-0 border-t border-grey-200 pt-[11px] text-[13px] text-muted-foreground dark:border-grey-700">
          Gedächtnis und Wiederkehrend wirken in Chats weiter, auch wenn sie ausgeblendet sind.
        </p>
      )}
    </div>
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
  shown,
  onToggle,
  onUp,
  onDown,
}: {
  card: ProjectSidebarCard;
  shown: boolean;
  onToggle: (card: ProjectSidebarCard, show: boolean) => void;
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
      </span>
      <Switch id={switchId} checked={shown} onCheckedChange={(v) => onToggle(card, v)} />
    </li>
  );
}
