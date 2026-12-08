import { type SheetChartData } from '../ai/buildChartData.js';

/**
 * Draws a chart as a self-contained SVG string. The sheet inserts charts as
 * images (see sheetCharts.ts), so everything — title, axes, legend — has to be
 * inside one SVG: Recharts puts its legend in an HTML wrapper outside the
 * <svg>, which would be lost on rasterising. Pure and DOM-free so the layout is
 * unit-testable; text widths are estimated, not measured.
 */

export interface ChartSize {
  width: number;
  height: number;
}

/** Default chart size in CSS px (the image is rasterised at 2×). */
export const CHART_SIZE: ChartSize = { width: 480, height: 320 };

/** Grünerator brand palette (same order as SheetChartFloat / packages/ui chart.tsx). */
const COLORS = ['#005538', '#57ab27', '#8AC9B0', '#46962b', '#e6007e', '#f5a623', '#2b6cb0'];

/** System font only: an SVG drawn as an image cannot load web fonts. */
const FONT = 'Arial, Helvetica, sans-serif';
const TEXT = '#1f1f1f';
const MUTED = '#5f5f5f';
const GRID = '#e6e6e6';
const PAD = 12;
const TICK_FONT = 11;
const TITLE_FONT = 14;
const LEGEND_FONT = 11;

const numberFormat = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2 });

function esc(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Rough Arial advance width; good enough to truncate and to place the legend. */
function textWidth(text: string, fontSize: number): number {
  return text.length * fontSize * 0.56;
}

function truncate(text: string, maxWidth: number, fontSize: number): string {
  if (textWidth(text, fontSize) <= maxWidth) return text;
  const chars = Math.max(1, Math.floor(maxWidth / (fontSize * 0.56)) - 1);
  return `${text.slice(0, chars)}…`;
}

function color(i: number): string {
  return COLORS[i % COLORS.length]!;
}

/**
 * Line patterns per series, so colour is never the only difference between
 * two lines (WCAG 1.4.1 — same rule as the chat's line charts, see
 * documentation/docs/basics/barrierefreiheit.md). The legend draws the pattern too.
 */
const DASHES = ['', '6 3', '2 3', '8 3 2 3', '1 3'];

function dashAttr(i: number): string {
  const dash = DASHES[i % DASHES.length]!;
  return dash ? ` stroke-dasharray="${dash}"` : '';
}

/** "Nice" axis ticks covering [min, max] (always including 0). */
export function niceTicks(min: number, max: number, target = 5): number[] {
  const lo = Math.min(0, min);
  const hi = Math.max(0, max);
  if (lo === hi) return [0, 1];
  const rough = (hi - lo) / target;
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * magnitude).find((s) => s >= rough) ?? rough;
  const start = Math.floor(lo / step) * step;
  const end = Math.ceil(hi / step) * step;
  const ticks: number[] = [];
  // Round away float noise (0.1 + 0.2) so labels stay clean.
  for (let v = start; v <= end + step / 2; v += step) ticks.push(Number(v.toPrecision(12)));
  return ticks;
}

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface LegendLayout {
  svg: string;
  height: number;
}

function legend(labels: string[], width: number, bottom: number, asLines: boolean): LegendLayout {
  // Line charts show a short stroke with the series' pattern, the rest a swatch.
  const swatch = asLines ? 20 : 10;
  const gap = 14;
  const lineHeight = 18;
  const items = labels.map((label, i) => {
    const text = truncate(label, width / 2, LEGEND_FONT);
    return { text, i, w: swatch + 5 + textWidth(text, LEGEND_FONT) };
  });
  // Greedy line wrapping, then centre each line.
  const lines: (typeof items)[] = [[]];
  let used = 0;
  for (const item of items) {
    const line = lines[lines.length - 1]!;
    if (line.length > 0 && used + gap + item.w > width) {
      lines.push([item]);
      used = item.w;
    } else {
      used += (line.length > 0 ? gap : 0) + item.w;
      line.push(item);
    }
  }
  const height = lines.length * lineHeight;
  let svg = '';
  lines.forEach((line, li) => {
    const lineWidth = line.reduce((sum, it, idx) => sum + it.w + (idx > 0 ? gap : 0), 0);
    let x = PAD + (width - lineWidth) / 2;
    const y = bottom - height + li * lineHeight + lineHeight / 2;
    for (const it of line) {
      svg += asLines
        ? `<line x1="${x}" x2="${x + swatch}" y1="${y}" y2="${y}" stroke="${color(it.i)}" stroke-width="2"${dashAttr(it.i)}/>`
        : `<rect x="${x}" y="${y - 5}" width="${swatch}" height="10" rx="2" fill="${color(it.i)}"/>`;
      svg += `<text x="${x + swatch + 5}" y="${y}" dominant-baseline="central" font-size="${LEGEND_FONT}" fill="${TEXT}">${esc(it.text)}</text>`;
      x += it.w + gap;
    }
  });
  return { svg, height };
}

function cartesian(data: SheetChartData, plot: Box): string {
  const { chartType, rows, seriesKeys, categoryKey } = data;
  const values = rows.flatMap((row) => seriesKeys.map((k) => Number(row[k]) || 0));
  const ticks = niceTicks(Math.min(...values), Math.max(...values));
  const yMin = ticks[0]!;
  const yMax = ticks[ticks.length - 1]!;
  const tickLabels = ticks.map((t) => numberFormat.format(t));
  const axisWidth = Math.max(...tickLabels.map((l) => textWidth(l, TICK_FONT))) + 8;
  const xLabelHeight = 18;

  const inner: Box = {
    x: plot.x + axisWidth,
    y: plot.y + TICK_FONT / 2,
    width: plot.width - axisWidth,
    height: plot.height - xLabelHeight - TICK_FONT / 2,
  };
  const yOf = (v: number) => inner.y + inner.height - ((v - yMin) / (yMax - yMin)) * inner.height;
  const slot = inner.width / Math.max(rows.length, 1);
  const centre = (i: number) => inner.x + slot * i + slot / 2;

  let svg = '';
  ticks.forEach((t, i) => {
    const y = yOf(t);
    svg += `<line x1="${inner.x}" x2="${inner.x + inner.width}" y1="${y}" y2="${y}" stroke="${t === 0 ? '#bdbdbd' : GRID}"/>`;
    svg += `<text x="${inner.x - 6}" y="${y}" text-anchor="end" dominant-baseline="central" font-size="${TICK_FONT}" fill="${MUTED}">${esc(tickLabels[i]!)}</text>`;
  });
  rows.forEach((row, i) => {
    const label = truncate(String(row[categoryKey] ?? ''), slot - 4, TICK_FONT);
    svg += `<text x="${centre(i)}" y="${inner.y + inner.height + 14}" text-anchor="middle" font-size="${TICK_FONT}" fill="${MUTED}">${esc(label)}</text>`;
  });

  const zeroY = yOf(0);
  if (chartType === 'bar') {
    const group = slot * 0.72;
    const barWidth = group / seriesKeys.length;
    rows.forEach((row, i) => {
      seriesKeys.forEach((key, s) => {
        const v = Number(row[key]) || 0;
        const y = Math.min(yOf(v), zeroY);
        const h = Math.abs(yOf(v) - zeroY);
        const x = centre(i) - group / 2 + s * barWidth;
        svg += `<rect class="bar" x="${x}" y="${y}" width="${Math.max(barWidth - 1, 1)}" height="${h}" fill="${color(s)}"/>`;
      });
    });
  } else {
    seriesKeys.forEach((key, s) => {
      const points = rows.map((row, i) => `${centre(i)},${yOf(Number(row[key]) || 0)}`);
      if (chartType === 'area' && rows.length > 0) {
        const area = [`${centre(0)},${zeroY}`, ...points, `${centre(rows.length - 1)},${zeroY}`];
        svg += `<polygon points="${area.join(' ')}" fill="${color(s)}" fill-opacity="0.3"/>`;
      }
      svg += `<polyline class="series" points="${points.join(' ')}" fill="none" stroke="${color(s)}" stroke-width="2"${dashAttr(s)}/>`;
      if (chartType === 'line') {
        rows.forEach((row, i) => {
          svg += `<circle cx="${centre(i)}" cy="${yOf(Number(row[key]) || 0)}" r="3" fill="${color(s)}"/>`;
        });
      }
    });
  }
  return svg;
}

function pie(data: SheetChartData, plot: Box): string {
  const key = data.seriesKeys[0]!;
  const slices = data.rows.map((row, i) => ({ i, v: Math.max(Number(row[key]) || 0, 0) }));
  const total = slices.reduce((sum, s) => sum + s.v, 0);
  const cx = plot.x + plot.width / 2;
  const cy = plot.y + plot.height / 2;
  const r = Math.max(Math.min(plot.width, plot.height) / 2 - 2, 1);
  const inner = data.chartType === 'donut' ? r * 0.55 : 0;
  if (total === 0) return '';

  let svg = '';
  let angle = -Math.PI / 2;
  for (const slice of slices) {
    if (slice.v === 0) continue;
    const sweep = (slice.v / total) * Math.PI * 2;
    if (sweep >= Math.PI * 2 - 1e-9) {
      // A single 100% slice: an arc with identical endpoints draws nothing,
      // so draw a full disc (pie) or a full ring (donut) instead.
      return inner > 0
        ? `<circle class="slice" cx="${cx}" cy="${cy}" r="${(r + inner) / 2}" fill="none" stroke="${color(slice.i)}" stroke-width="${r - inner}"/>`
        : `<circle class="slice" cx="${cx}" cy="${cy}" r="${r}" fill="${color(slice.i)}"/>`;
    }
    const end = angle + sweep;
    const large = sweep > Math.PI ? 1 : 0;
    const p = (rad: number, a: number) => `${cx + rad * Math.cos(a)},${cy + rad * Math.sin(a)}`;
    const d =
      inner > 0
        ? `M${p(r, angle)} A${r},${r} 0 ${large} 1 ${p(r, end)} L${p(inner, end)} A${inner},${inner} 0 ${large} 0 ${p(inner, angle)} Z`
        : `M${cx},${cy} L${p(r, angle)} A${r},${r} 0 ${large} 1 ${p(r, end)} Z`;
    svg += `<path class="slice" d="${d}" fill="${color(slice.i)}" stroke="#fff" stroke-width="1"/>`;
    angle = end;
  }
  return svg;
}

export function buildChartSvg(data: SheetChartData, size: ChartSize = CHART_SIZE): string {
  const { width, height } = size;
  const isPie = data.chartType === 'pie' || data.chartType === 'donut';
  const empty = data.rows.length === 0 || data.seriesKeys.length === 0;

  let body = '';
  let top = PAD;
  if (data.title) {
    const title = truncate(data.title, width - 2 * PAD, TITLE_FONT);
    body += `<text x="${width / 2}" y="${top + TITLE_FONT}" text-anchor="middle" font-size="${TITLE_FONT}" font-weight="bold" fill="${TEXT}">${esc(title)}</text>`;
    top += TITLE_FONT + 10;
  }

  if (empty) {
    body += `<text x="${width / 2}" y="${height / 2}" text-anchor="middle" font-size="12" fill="${MUTED}">Keine Diagrammdaten</text>`;
  } else {
    const labels = isPie
      ? data.rows.map((row) => String(row[data.categoryKey] ?? ''))
      : data.seriesKeys;
    const asLines = data.chartType === 'line' || data.chartType === 'area';
    const leg = legend(labels, width - 2 * PAD, height - PAD, asLines);
    body += leg.svg;
    const plot: Box = {
      x: PAD,
      y: top,
      width: width - 2 * PAD,
      height: height - PAD - leg.height - 8 - top,
    };
    body += isPie ? pie(data, plot) : cartesian(data, plot);
  }

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="${FONT}">` +
    `<rect width="${width}" height="${height}" fill="#fff"/>${body}</svg>`
  );
}
