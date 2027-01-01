import { memo, useCallback, useMemo } from 'react';

import { FIELD_IDS } from '../types';

import type { Field, Row, BoardView, SelectOption, CellValue } from '../types';
import type { GanttFeature, GanttStatus } from '@/components/kibo-ui/gantt';

import {
  GanttProvider,
  GanttSidebar,
  GanttSidebarGroup,
  GanttSidebarItem,
  GanttTimeline,
  GanttHeader,
  GanttFeatureList,
  GanttFeatureListGroup,
  GanttFeatureRow,
  GanttToday,
} from '@/components/kibo-ui/gantt';

interface BoardGanttViewProps {
  fields: Field[];
  rows: Row[];
  activeView: BoardView | null;
  onRowClick: (row: Row) => void;
  onCellUpdate?: (rowId: string, fieldId: string, value: CellValue) => void;
}

// Local YYYY-MM-DD like the card detail panel — toISOString() would shift a day
// backwards in timezones east of UTC.
const toDateCell = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

/**
 * Cells a moved or resized bar writes. The end goes to the view's end field, or
 * to the card's own end date on views without one (#6306).
 */
export function ganttMoveUpdates(
  view: Pick<BoardView, 'dateFieldId' | 'endDateFieldId'> | null,
  startAt: Date,
  endAt: Date | null
): [fieldId: string, value: string][] {
  const updates: [string, string][] = [
    [view?.dateFieldId ?? FIELD_IDS.DUE_DATE, toDateCell(startAt)],
  ];
  if (endAt) updates.push([view?.endDateFieldId ?? FIELD_IDS.END_DATE, toDateCell(endAt)]);
  return updates;
}

export const BoardGanttView = memo(function BoardGanttView({
  fields,
  rows,
  activeView,
  onRowClick,
  onCellUpdate,
}: BoardGanttViewProps) {
  const dateFieldId = activeView?.dateFieldId ?? FIELD_IDS.DUE_DATE;
  // Views from before #6306 carry no endDateFieldId; they share the card's own
  // end date, which the card panel also edits (the non-drag path).
  const endDateFieldId = activeView?.endDateFieldId ?? FIELD_IDS.END_DATE;
  const statusField = useMemo(() => fields.find((f) => f.id === FIELD_IDS.STATUS), [fields]);
  const statusOptions = useMemo(
    () => (statusField?.typeOptions.options ?? []) as SelectOption[],
    [statusField]
  );

  // Group rows by status for sidebar groups
  const groupedFeatures = useMemo(() => {
    const groups: { status: GanttStatus; features: GanttFeature[]; rows: Row[] }[] = [];
    const groupMap = new Map<
      string,
      { status: GanttStatus; features: GanttFeature[]; rows: Row[] }
    >();

    for (const opt of statusOptions) {
      const g = {
        status: { id: opt.id, name: opt.name, color: opt.color },
        features: [] as GanttFeature[],
        rows: [] as Row[],
      };
      groups.push(g);
      groupMap.set(opt.id, g);
    }

    const ungrouped = {
      status: { id: '_none', name: 'Ohne Status', color: '#999' },
      features: [] as GanttFeature[],
      rows: [] as Row[],
    };

    for (const row of rows) {
      const dateVal = row.cells[dateFieldId] as string | null;
      if (!dateVal) continue;

      const title = (row.cells[FIELD_IDS.TITLE] as string) || '';
      const statusId = row.cells[FIELD_IDS.STATUS] as string | null;
      const date = new Date(dateVal);

      // Without a stored end (or with one before the start) the bar spans a week.
      const endDateVal = row.cells[endDateFieldId] as string | null;
      const storedEnd = endDateVal ? new Date(endDateVal) : null;
      const endDate =
        storedEnd && storedEnd >= date
          ? storedEnd
          : new Date(date.getTime() + 7 * 24 * 60 * 60 * 1000);

      const group = statusId ? groupMap.get(statusId) : null;
      const target = group ?? ungrouped;

      const feature: GanttFeature = {
        id: row.id,
        name: title,
        startAt: date,
        endAt: endDate,
        status: target.status,
      };

      target.features.push(feature);
      target.rows.push(row);
    }

    if (ungrouped.features.length > 0) groups.push(ungrouped);
    return groups.filter((g) => g.features.length > 0);
  }, [rows, dateFieldId, statusOptions, endDateFieldId]);

  const rowById = useMemo(() => new Map(rows.map((r) => [r.id, r])), [rows]);

  const handleMove = useCallback(
    (id: string, startAt: Date, endAt: Date | null) => {
      if (!onCellUpdate) return;
      for (const [fieldId, value] of ganttMoveUpdates(activeView, startAt, endAt)) {
        onCellUpdate(id, fieldId, value);
      }
    },
    [onCellUpdate, activeView]
  );

  return (
    <div className="flex-1 overflow-hidden p-md sm:p-lg">
      <GanttProvider range="monthly" zoom={100}>
        <GanttSidebar>
          {groupedFeatures.map((group) => (
            <GanttSidebarGroup key={group.status.id} name={group.status.name}>
              {group.features.map((f) => (
                <GanttSidebarItem
                  key={f.id}
                  feature={f}
                  onSelectItem={(id) => {
                    const row = rowById.get(id);
                    if (row) onRowClick(row);
                  }}
                />
              ))}
            </GanttSidebarGroup>
          ))}
        </GanttSidebar>
        <GanttTimeline>
          <GanttHeader />
          <GanttFeatureList>
            {groupedFeatures.map((group) => (
              <GanttFeatureListGroup key={group.status.id}>
                <GanttFeatureRow features={group.features} onMove={onCellUpdate && handleMove}>
                  {(feature) => (
                    <p className="flex-1 truncate text-xs text-foreground">{feature.name}</p>
                  )}
                </GanttFeatureRow>
              </GanttFeatureListGroup>
            ))}
          </GanttFeatureList>
          <GanttToday />
        </GanttTimeline>
      </GanttProvider>
    </div>
  );
});
