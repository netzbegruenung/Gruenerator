import { PillMenuItem, PillMenuSeparator } from '@gruenerator/shared/components/EditorChrome';
import { DropdownMenuSub, DropdownMenuSubContent, DropdownMenuSubTrigger } from '@gruenerator/ui';
import { memo } from 'react';
import { FiBarChart2, FiCalendar, FiCheck, FiColumns, FiGrid, FiList } from 'react-icons/fi';

import type { BoardView, ViewLayout } from '../types';

export const VIEW_ICONS: Record<ViewLayout, typeof FiColumns> = {
  kanban: FiColumns,
  table: FiGrid,
  list: FiList,
  calendar: FiCalendar,
  gantt: FiBarChart2,
};

export const VIEW_LABELS: Record<ViewLayout, string> = {
  kanban: 'Kanban',
  table: 'Tabelle',
  list: 'Liste',
  calendar: 'Kalender',
  gantt: 'Gantt',
};

interface ViewSwitcherProps {
  views: BoardView[];
  activeViewId: string;
  onViewChange: (viewId: string) => void;
  onAddView: (layout: ViewLayout) => void;
  onDeleteView: (viewId: string) => void;
  /** Opens the fields of the board's cards; left out for viewers. */
  onEditFields?: () => void;
  /** The entries alone, for a menu of their own (the app, whose title menu is native). */
  entriesOnly?: boolean;
}

/**
 * „Ansicht: Kanban ›“ in the title menu: the submenu switches, adds and deletes
 * views. „Felder …“ sits next to it, not inside: fields belong to the board, not
 * to one view. Text only, like the whole menu.
 */
export const ViewSwitcher = memo(function ViewSwitcher({
  views,
  activeViewId,
  onViewChange,
  onAddView,
  onDeleteView,
  onEditFields,
  entriesOnly,
}: ViewSwitcherProps) {
  const active = views.find((v) => v.id === activeViewId) ?? views[0];
  if (!active) return null;
  const existingLayouts = new Set(views.map((v) => v.layout));
  const addable = (Object.keys(VIEW_LABELS) as ViewLayout[]).filter(
    (layout) => !existingLayouts.has(layout)
  );

  const fieldsItem = onEditFields && <PillMenuItem onSelect={onEditFields}>Felder …</PillMenuItem>;

  const entries = (
    <>
      {views.map((view) => (
        <PillMenuItem key={view.id} onSelect={() => onViewChange(view.id)}>
          {view.name}
          {view.id === active.id && <FiCheck className="ml-auto" />}
        </PillMenuItem>
      ))}
      {addable.length > 0 && (
        <>
          <PillMenuSeparator />
          {addable.map((layout) => (
            <PillMenuItem key={layout} onSelect={() => onAddView(layout)}>
              {VIEW_LABELS[layout]} hinzufügen
            </PillMenuItem>
          ))}
        </>
      )}
      {((entriesOnly && fieldsItem) || views.length > 1) && <PillMenuSeparator />}
      {entriesOnly && fieldsItem}
      {views.length > 1 && (
        <PillMenuItem className="ec-menu-item--danger" onSelect={() => onDeleteView(active.id)}>
          „{active.name}“ entfernen
        </PillMenuItem>
      )}
    </>
  );
  if (entriesOnly) return entries;

  return (
    <>
      <DropdownMenuSub>
        <DropdownMenuSubTrigger className="ec-menu-item">
          Ansicht: {active.name}
        </DropdownMenuSubTrigger>
        <DropdownMenuSubContent className="ec-menu">{entries}</DropdownMenuSubContent>
      </DropdownMenuSub>
      {fieldsItem}
    </>
  );
});
