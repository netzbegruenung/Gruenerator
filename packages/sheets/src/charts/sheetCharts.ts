import { ImageSourceType } from '@univerjs/core';
import { type FWorkbook, type FWorksheet } from '@univerjs/preset-sheets-core';
// Type augmentation: newOverGridImage/insertImages/getImages/updateImages on FWorksheet.
import '@univerjs/preset-sheets-drawing';

import { buildChartData, type SheetChartData } from '../ai/buildChartData.js';

import { buildChartSvg, CHART_SIZE } from './chartSvg.js';

/**
 * Charts live in the sheet as ordinary Univer images. Moving, resizing,
 * deleting, undo and collaborative sync are then Univer's own drawing
 * behaviour — the float-DOM charts this replaces had none of that (#781ab046bc).
 *
 * The price is that an image is a snapshot. Each chart therefore carries its
 * recipe in the drawing's `name` (persisted with the drawing in the snapshot
 * and the mutation log), and `refreshCharts` redraws every chart from its
 * current source range.
 */

export type SheetChartType = SheetChartData['chartType'];

export const CHART_TYPE_LABELS: Record<SheetChartType, string> = {
  bar: 'Balkendiagramm',
  line: 'Liniendiagramm',
  area: 'Flächendiagramm',
  pie: 'Tortendiagramm',
  donut: 'Ringdiagramm',
};

const CHART_NAME_PREFIX = 'gruenerator-chart:';

export interface ChartSpec {
  /** A1 range on the chart's own sheet: header row + label column. */
  range: string;
  chartType: SheetChartType;
  title: string;
}

export function encodeChartSpec(spec: ChartSpec): string {
  return CHART_NAME_PREFIX + JSON.stringify(spec);
}

/** null for every drawing that is not one of our charts (plain images). */
export function decodeChartSpec(name: string | null | undefined): ChartSpec | null {
  if (!name?.startsWith(CHART_NAME_PREFIX)) return null;
  try {
    const raw = JSON.parse(name.slice(CHART_NAME_PREFIX.length)) as Partial<ChartSpec>;
    // hasOwn, not `in`: `in` also accepts inherited names like "toString".
    if (
      typeof raw.range !== 'string' ||
      !raw.chartType ||
      !Object.hasOwn(CHART_TYPE_LABELS, raw.chartType)
    ) {
      return null;
    }
    return { range: raw.range, chartType: raw.chartType, title: raw.title ?? '' };
  } catch {
    return null;
  }
}

function readChartData(sheet: FWorksheet, spec: ChartSpec): SheetChartData {
  // LOGICAL values (getCellDatas().v), not display strings, so numbers stay numeric.
  const values = sheet
    .getRange(spec.range)
    .getCellDatas()
    .map((row) => (row ?? []).map((c) => c?.v ?? null));
  return buildChartData(values, spec.chartType, spec.title);
}

function altText(data: SheetChartData): string {
  const what = data.title || `${data.seriesKeys.join(', ')} nach ${data.categoryKey}`;
  return `${CHART_TYPE_LABELS[data.chartType]}: ${what}`;
}

/** SVG → PNG data URL at 2× so the chart stays sharp when the sheet is zoomed. */
async function renderPng(data: SheetChartData): Promise<string> {
  const scale = 2;
  const svg = buildChartSvg(data);
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await img.decode();
  const canvas = document.createElement('canvas');
  canvas.width = CHART_SIZE.width * scale;
  canvas.height = CHART_SIZE.height * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas nicht verfügbar');
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/png');
}

function hasChartData(data: SheetChartData): boolean {
  return data.rows.length > 0 && data.seriesKeys.length > 0;
}

/**
 * Inserts a chart for `spec.range` to the right of the data. Returns null on
 * success, otherwise the reason in German (shown to the person / the chat).
 */
export async function insertChart(sheet: FWorksheet, spec: ChartSpec): Promise<string | null> {
  const data = readChartData(sheet, spec);
  if (!hasChartData(data)) {
    return 'Diagramm übersprungen: kein auswertbarer Datenbereich (erste Zeile Überschriften, erste Spalte Beschriftungen, rechts davon Zahlen).';
  }
  const range = sheet.getRange(spec.range);
  const source = await renderPng(data);
  const image = await sheet
    .newOverGridImage()
    .setSource(source, ImageSourceType.BASE64)
    .setColumn(range.getLastColumn() + 2)
    .setRow(range.getRow())
    .setWidth(CHART_SIZE.width)
    .setHeight(CHART_SIZE.height)
    .buildAsync();
  sheet.insertImages([{ ...image, name: encodeChartSpec(spec), description: altText(data) }]);
  return null;
}

/** Redraws every chart in the workbook from its source range. Returns the count. */
export async function refreshCharts(workbook: FWorkbook): Promise<number> {
  let refreshed = 0;
  for (const sheet of workbook.getSheets()) {
    const updates = [];
    for (const image of sheet.getImages()) {
      const current = await image.toBuilder().buildAsync();
      const spec = decodeChartSpec(current.name);
      if (!spec) continue;
      const data = readChartData(sheet, spec);
      if (!hasChartData(data)) continue;
      updates.push({
        ...current,
        source: await renderPng(data),
        imageSourceType: ImageSourceType.BASE64,
        description: altText(data),
      });
    }
    if (updates.length > 0) {
      sheet.updateImages(updates);
      refreshed += updates.length;
    }
  }
  return refreshed;
}
