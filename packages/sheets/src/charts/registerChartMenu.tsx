import { CommandType, ICommandService } from '@univerjs/core';
import { IconManager, type IIconProps, MessageType } from '@univerjs/preset-sheets-core';
import { type FUniver, type Univer } from '@univerjs/presets';

import {
  CHART_TYPE_LABELS,
  insertChart,
  refreshCharts,
  type SheetChartType,
} from './sheetCharts.js';

const ICON_KEY = 'GrueneratorChartIcon';

/** Bar-chart glyph in Univer's 16px icon style (currentColor, no dependency). */
function ChartIcon({ className, style }: IIconProps) {
  return (
    <svg
      className={className}
      style={style}
      width="1em"
      height="1em"
      viewBox="0 0 16 16"
      fill="currentColor"
      aria-hidden="true"
    >
      <rect x="2" y="8" width="3" height="6" rx="0.5" />
      <rect x="6.5" y="4" width="3" height="10" rx="0.5" />
      <rect x="11" y="6" width="3" height="8" rx="0.5" />
    </svg>
  );
}

const MENU_TYPES: SheetChartType[] = ['bar', 'line', 'area', 'pie', 'donut'];

/**
 * Adds „Diagramm" to the ribbon's Einfügen tab: one entry per chart type (uses
 * the selection, or the data block around the cursor when only one cell is
 * selected) and „Diagramme aktualisieren", which redraws all charts from their
 * current data. Univer's own charts are Pro-only; see sheetCharts.ts.
 */
export function registerChartMenu(univer: Univer, univerAPI: FUniver): void {
  // Menu icons resolve through Univer's IconManager, not registerComponent.
  univer.__getInjector().get(IconManager).register(ICON_KEY, ChartIcon);

  const notify = (content: string, type: MessageType) =>
    univerAPI.showMessage({ content, type, duration: 4000 });

  const insert = async (chartType: SheetChartType) => {
    const workbook = univerAPI.getActiveWorkbook();
    const selection = workbook?.getActiveRange();
    if (!workbook || !selection) return;
    const single = selection.getWidth() === 1 && selection.getHeight() === 1;
    const range = single ? selection.getDataRegion() : selection;
    if (range.getWidth() < 2 || range.getHeight() < 2) {
      notify(
        'Markiere die Daten für das Diagramm: erste Zeile Überschriften, erste Spalte Beschriftungen, rechts davon Zahlen.',
        MessageType.Warning
      );
      return;
    }
    const error = await insertChart(workbook.getActiveSheet(), {
      range: range.getA1Notation(),
      chartType,
      title: '',
    });
    if (error) notify(error, MessageType.Warning);
  };

  const refresh = async () => {
    const workbook = univerAPI.getActiveWorkbook();
    if (!workbook) return;
    const count = await refreshCharts(workbook);
    notify(
      count === 0
        ? 'In dieser Tabelle gibt es keine Diagramme.'
        : count === 1
          ? 'Diagramm aktualisiert.'
          : `${count} Diagramme aktualisiert.`,
      count === 0 ? MessageType.Info : MessageType.Success
    );
  };

  const reportFailure = (err: unknown) => {
    console.error('[sheets] chart action failed', err);
    notify('Das Diagramm konnte nicht erstellt werden.', MessageType.Error);
  };

  // Two Univer quirks shape this block:
  // - The entries are appended one by one UNDER the submenu id instead of via
  //   FSubmenu.addSubmenu: that nests them in "-group-N" sections, which the
  //   context menu flattens but the ribbon dropdown does not (it opened empty).
  // - The ribbon dropdown executes the entry's MENU id as a command, not the
  //   commandId createMenu() generates for a callback. So every entry is a
  //   command of its own whose id is also its menu id, like Univer's own items.
  const SUBMENU_ID = 'gruenerator.sheet.chart';
  const parent = ['ribbon.insert.media', SUBMENU_ID];
  const commands = univer.__getInjector().get(ICommandService);
  const addEntry = (id: string, title: string, order: number, run: () => Promise<unknown>) => {
    if (!commands.hasCommand(id)) {
      commands.registerCommand({
        id,
        type: CommandType.COMMAND,
        handler: () => {
          void run().catch(reportFailure);
          return true;
        },
      });
    }
    univerAPI.createMenu({ id, title, order, action: id }).appendTo(parent);
  };

  univerAPI
    .createSubmenu({
      id: SUBMENU_ID,
      title: 'Diagramm',
      tooltip: 'Diagramm einfügen',
      icon: ICON_KEY,
    })
    .appendTo('ribbon.insert.media');
  MENU_TYPES.forEach((chartType, order) =>
    addEntry(`${SUBMENU_ID}.${chartType}`, CHART_TYPE_LABELS[chartType], order, () =>
      insert(chartType)
    )
  );
  addEntry(`${SUBMENU_ID}.refresh`, 'Diagramme aktualisieren', MENU_TYPES.length, refresh);
}
