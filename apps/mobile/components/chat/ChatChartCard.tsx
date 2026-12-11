import { CHART_PALETTE } from '@gruenerator/contracts';
import { Fragment, useId, useState } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import Svg, {
  Circle,
  Defs,
  Line as SvgLine,
  Path,
  Pattern,
  Rect,
  Text as SvgText,
} from 'react-native-svg';

import { spacing, borderRadius, BODY_FONT, chatType } from '../../theme';

import type { Theme } from '../../theme/colors';
import type { ChartData } from '@gruenerator/chat';

function colorAt(colors: string[] | undefined, index: number): string {
  if (colors && colors.length > 0) return colors[index % colors.length];
  return CHART_PALETTE[index % CHART_PALETTE.length];
}

/**
 * Second cue besides colour per series (WCAG 1.4.1), the same as the web chart
 * (`packages/ui/src/components/chart.tsx`): lines get a dash, bars and areas a
 * fill pattern. The first series stays plain; the legend shows the same cue.
 */
const SERIES_DASHES = [undefined, '6 3', '2 3', '9 3 2 3'] as const;

export function seriesDash(index: number): string | undefined {
  return SERIES_DASHES[index % SERIES_DASHES.length];
}

/** 0 = solid (first series only), 1 = hatch, 2 = dots, 3 = cross-hatch. */
export function patternShape(index: number): number {
  return index === 0 ? 0 : ((index - 1) % 3) + 1;
}

/** SVG ids must not carry the colons of `useId`. */
const patternId = (chartId: string, index: number) =>
  `${chartId.replace(/[^a-zA-Z0-9_-]/g, '')}-p${index}`;

function seriesFill(chart: ChartData, chartId: string, index: number): string {
  return patternShape(index) === 0
    ? colorAt(chart.colors, index)
    : `url(#${patternId(chartId, index)})`;
}

function SeriesPatterns({ chart, chartId }: { chart: ChartData; chartId: string }) {
  return (
    <Defs>
      {chart.yKeys.map((key, i) => {
        const shape = patternShape(i);
        if (shape === 0) return null;
        const color = colorAt(chart.colors, i);
        return (
          <Pattern
            key={key}
            id={patternId(chartId, i)}
            width={6}
            height={6}
            patternUnits="userSpaceOnUse"
            patternTransform={shape === 1 ? 'rotate(45)' : undefined}
          >
            <Rect width={6} height={6} fill={color} fillOpacity={0.25} />
            {shape === 1 ? (
              <SvgLine x1={0} y1={0} x2={0} y2={6} stroke={color} strokeWidth={3} />
            ) : null}
            {shape === 2 ? <Circle cx={3} cy={3} r={1.6} fill={color} /> : null}
            {shape === 3 ? (
              <Path d="M0 3H6M3 0V6" stroke={color} strokeWidth={1.2} fill="none" />
            ) : null}
          </Pattern>
        );
      })}
    </Defs>
  );
}

/** Direct label per slice, as on the web: the name sits at the slice, not only in the legend. */
export function sliceLabel(name: string, share: number): string {
  const short = name.length > 14 ? `${name.slice(0, 13)}…` : name;
  return `${short} ${Math.round(share * 100)} %`;
}

function toNumber(value: string | number | undefined): number {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  const parsed = parseFloat(value ?? '');
  return Number.isFinite(parsed) ? parsed : 0;
}

/** "Nice" y-axis ticks: 0 … a rounded-up max in ~4 steps (1/2/5×10ⁿ). */
function niceTicks(maxValue: number): number[] {
  if (maxValue <= 0) return [0, 1];
  const roughStep = maxValue / 4;
  const magnitude = 10 ** Math.floor(Math.log10(roughStep));
  const residual = roughStep / magnitude;
  const step = (residual > 5 ? 10 : residual > 2 ? 5 : residual > 1 ? 2 : 1) * magnitude;
  const ticks: number[] = [];
  for (let tick = 0; tick < maxValue + step; tick += step) ticks.push(tick);
  return ticks;
}

function formatTick(value: number): string {
  if (Math.abs(value) >= 1000) return `${Math.round(value / 1000)}k`;
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

const CHART_HEIGHT = 220;
const AXIS_LEFT = 36;
const AXIS_BOTTOM = 18;
const TOP_PAD = 8;
const RIGHT_PAD = 8;

interface PlotProps {
  chart: ChartData;
  width: number;
  theme: Theme;
  chartId: string;
}

function CartesianPlot({ chart, width, theme, chartId }: PlotProps) {
  const plotW = width - AXIS_LEFT - RIGHT_PAD;
  const plotH = CHART_HEIGHT - AXIS_BOTTOM - TOP_PAD;
  // Stacking is drawn for bars only; a stacked area falls back to overlaid
  // areas, which still shows every series.
  const stacked = chart.type === 'bar' && (chart.stacked === true || chart.percent === true);
  const percent = stacked && chart.percent === true;
  // Percent mode normalises each row to shares of 1 before anything is drawn.
  const rows = percent
    ? chart.data.map((row) => {
        const total = chart.yKeys.reduce((sum, key) => sum + toNumber(row[key]), 0);
        const shares: Record<string, string | number> = { ...row };
        for (const key of chart.yKeys) shares[key] = total > 0 ? toNumber(row[key]) / total : 0;
        return shares;
      })
    : chart.data;
  const maxValue = percent
    ? 1
    : stacked
      ? Math.max(0, ...rows.map((row) => chart.yKeys.reduce((s, k) => s + toNumber(row[k]), 0)))
      : Math.max(0, ...rows.flatMap((row) => chart.yKeys.map((key) => toNumber(row[key]))));
  const ticks = percent ? [0, 0.25, 0.5, 0.75, 1] : niceTicks(maxValue);
  const yMax = ticks[ticks.length - 1] || 1;
  const yFor = (value: number) => TOP_PAD + plotH - (value / yMax) * plotH;

  // Thin x labels to at most 6 so long series stay readable.
  const labelStep = Math.max(1, Math.ceil(rows.length / 6));

  const groupWidth = plotW / rows.length;
  const centerX = (index: number) => AXIS_LEFT + groupWidth * (index + 0.5);

  const seriesPath = (key: string, close: boolean): string => {
    const points = rows.map((row, i) => `${centerX(i)} ${yFor(toNumber(row[key]))}`);
    let path = `M ${points[0]}`;
    for (let i = 1; i < points.length; i++) path += ` L ${points[i]}`;
    if (close) {
      path += ` L ${centerX(rows.length - 1)} ${yFor(0)} L ${centerX(0)} ${yFor(0)} Z`;
    }
    return path;
  };

  const barWidth = stacked ? groupWidth * 0.6 : (groupWidth * 0.7) / chart.yKeys.length;

  return (
    <Svg width={width} height={CHART_HEIGHT}>
      <SeriesPatterns chart={chart} chartId={chartId} />
      {ticks.map((tick) => (
        <SvgLine
          key={`grid-${tick}`}
          x1={AXIS_LEFT}
          y1={yFor(tick)}
          x2={width - RIGHT_PAD}
          y2={yFor(tick)}
          stroke={theme.border}
          strokeWidth={StyleSheet.hairlineWidth}
        />
      ))}
      {ticks.map((tick) => (
        <SvgText
          key={`tick-${tick}`}
          x={AXIS_LEFT - 6}
          y={yFor(tick) + 4}
          fontSize={11}
          fill={theme.textSecondary}
          textAnchor="end"
        >
          {percent ? `${Math.round(tick * 100)} %` : formatTick(tick)}
        </SvgText>
      ))}
      {rows.map((row, i) =>
        i % labelStep === 0 ? (
          <SvgText
            key={`x-${i}`}
            x={centerX(i)}
            y={CHART_HEIGHT - 4}
            fontSize={11}
            fill={theme.textSecondary}
            textAnchor="middle"
          >
            {String(row[chart.xKey] ?? '')}
          </SvgText>
        ) : null
      )}
      {stacked &&
        rows.map((row, rowIndex) => {
          let base = 0;
          return chart.yKeys.map((key, seriesIndex) => {
            const value = toNumber(row[key]);
            const top = base + value;
            const rect = (
              <Rect
                key={`stack-${rowIndex}-${key}`}
                x={centerX(rowIndex) - barWidth / 2}
                y={yFor(top)}
                width={barWidth}
                height={Math.max(0, yFor(base) - yFor(top))}
                fill={seriesFill(chart, chartId, seriesIndex)}
                stroke={colorAt(chart.colors, seriesIndex)}
                strokeWidth={patternShape(seriesIndex) === 0 ? 0 : 1}
              />
            );
            base = top;
            return rect;
          });
        })}
      {chart.type === 'bar' &&
        !stacked &&
        rows.map((row, rowIndex) =>
          chart.yKeys.map((key, seriesIndex) => {
            const value = toNumber(row[key]);
            const x =
              centerX(rowIndex) - (barWidth * chart.yKeys.length) / 2 + barWidth * seriesIndex;
            return (
              <Rect
                key={`bar-${rowIndex}-${key}`}
                x={x}
                y={yFor(value)}
                width={barWidth}
                height={Math.max(0, yFor(0) - yFor(value))}
                rx={3}
                fill={seriesFill(chart, chartId, seriesIndex)}
                stroke={colorAt(chart.colors, seriesIndex)}
                strokeWidth={patternShape(seriesIndex) === 0 ? 0 : 1}
              />
            );
          })
        )}
      {(chart.type === 'line' || chart.type === 'area') &&
        chart.yKeys.map((key, seriesIndex) => (
          <Path
            key={`series-${key}`}
            d={seriesPath(key, chart.type === 'area')}
            stroke={colorAt(chart.colors, seriesIndex)}
            strokeWidth={2}
            strokeDasharray={seriesDash(seriesIndex)}
            fill={chart.type === 'area' ? seriesFill(chart, chartId, seriesIndex) : 'none'}
            fillOpacity={chart.type === 'area' && patternShape(seriesIndex) === 0 ? 0.2 : 1}
          />
        ))}
    </Svg>
  );
}

/** SVG arc path for a pie/donut slice between two angles (radians, 0 = top). */
function slicePath(
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  startAngle: number,
  endAngle: number
): string {
  const pointAt = (radius: number, angle: number) => ({
    x: cx + radius * Math.sin(angle),
    y: cy - radius * Math.cos(angle),
  });
  const largeArc = endAngle - startAngle > Math.PI ? 1 : 0;
  const outerStart = pointAt(outerR, startAngle);
  const outerEnd = pointAt(outerR, endAngle);
  if (innerR <= 0) {
    return `M ${cx} ${cy} L ${outerStart.x} ${outerStart.y} A ${outerR} ${outerR} 0 ${largeArc} 1 ${outerEnd.x} ${outerEnd.y} Z`;
  }
  const innerStart = pointAt(innerR, endAngle);
  const innerEnd = pointAt(innerR, startAngle);
  return (
    `M ${outerStart.x} ${outerStart.y} A ${outerR} ${outerR} 0 ${largeArc} 1 ${outerEnd.x} ${outerEnd.y} ` +
    `L ${innerStart.x} ${innerStart.y} A ${innerR} ${innerR} 0 ${largeArc} 0 ${innerEnd.x} ${innerEnd.y} Z`
  );
}

/** Smallest pie that still leaves room for the outside slice labels. */
const MIN_LABELLED_RADIUS = 30;
const LABEL_ROOM = 70;

/**
 * Radius of the pie and whether the outside labels fit. On a narrow card the labels
 * are dropped instead of shrinking the pie to nothing; the legend still names every slice.
 */
export function pieGeometry(width: number): { outerR: number; withLabels: boolean } {
  const maxR = CHART_HEIGHT / 2 - 24;
  const labelledR = width / 2 - LABEL_ROOM;
  if (labelledR >= MIN_LABELLED_RADIUS)
    return { outerR: Math.min(labelledR, maxR), withLabels: true };
  return { outerR: Math.max(1, Math.min(width / 2 - 4, maxR)), withLabels: false };
}

function PiePlot({ chart, width, theme }: Omit<PlotProps, 'chartId'>) {
  const valueKey = chart.yKeys[0];
  const values = chart.data.map((row) => Math.max(0, toNumber(row[valueKey])));
  const total = values.reduce((sum, v) => sum + v, 0);
  if (total <= 0) return null;

  const cx = width / 2;
  const cy = CHART_HEIGHT / 2;
  const { outerR, withLabels } = pieGeometry(width);
  const innerR = chart.type === 'donut' ? outerR * 0.55 : 0;

  // Cumulative slice angles, precomputed (no render-time mutation). The sweep
  // is capped just below 2π so a single 100% slice still draws as an arc.
  const slices = values.reduce<Array<{ start: number; end: number }>>((acc, value) => {
    const start = acc.length > 0 ? acc[acc.length - 1].end : 0;
    const sweep = Math.min((value / total) * Math.PI * 2, Math.PI * 2 - 0.001);
    acc.push({ start, end: start + sweep });
    return acc;
  }, []);

  return (
    <Svg width={width} height={CHART_HEIGHT}>
      {slices.map((slice, index) =>
        slice.end - slice.start <= 0 ? null : (
          <Path
            key={`slice-${index}`}
            d={slicePath(cx, cy, outerR, innerR, slice.start, slice.end)}
            fill={colorAt(chart.colors, index)}
            stroke={theme.background}
            strokeWidth={1}
          />
        )
      )}
      {slices.map((slice, index) => {
        if (!withLabels || slice.end - slice.start <= 0) return null;
        const mid = (slice.start + slice.end) / 2;
        const edge = { x: cx + outerR * Math.sin(mid), y: cy - outerR * Math.cos(mid) };
        const out = {
          x: cx + (outerR + 10) * Math.sin(mid),
          y: cy - (outerR + 10) * Math.cos(mid),
        };
        const right = Math.sin(mid) >= 0;
        return (
          <Fragment key={`label-${index}`}>
            <SvgLine
              x1={edge.x}
              y1={edge.y}
              x2={out.x}
              y2={out.y}
              stroke={theme.textSecondary}
              strokeWidth={StyleSheet.hairlineWidth}
            />
            <SvgText
              x={out.x + (right ? 3 : -3)}
              y={out.y + 4}
              fontSize={11}
              fill={theme.textSecondary}
              textAnchor={right ? 'start' : 'end'}
            >
              {sliceLabel(String(chart.data[index]?.[chart.xKey] ?? ''), values[index] / total)}
            </SvgText>
          </Fragment>
        );
      })}
    </Svg>
  );
}

function Legend({ chart, theme, chartId }: { chart: ChartData; theme: Theme; chartId: string }) {
  const isPie = chart.type === 'pie' || chart.type === 'donut';
  const isLine = chart.type === 'line';
  const items = isPie
    ? chart.data.map((row, i) => ({
        label: String(row[chart.xKey] ?? ''),
        color: colorAt(chart.colors, i),
        index: -1,
      }))
    : chart.yKeys.map((key, i) => ({ label: key, color: colorAt(chart.colors, i), index: i }));
  if (!isPie && items.length < 2) return null;
  return (
    <View style={styles.legend}>
      {items.map((item) => (
        <View key={item.label} style={styles.legendItem}>
          {item.index < 0 ? (
            <Svg width={8} height={8}>
              <Circle cx={4} cy={4} r={4} fill={item.color} />
            </Svg>
          ) : isLine ? (
            <Svg width={18} height={8} testID={`legend-dash-${item.index}`}>
              <SvgLine
                x1={0}
                y1={4}
                x2={18}
                y2={4}
                stroke={item.color}
                strokeWidth={2}
                strokeDasharray={seriesDash(item.index)}
              />
            </Svg>
          ) : (
            <Svg width={12} height={12} testID={`legend-fill-${item.index}`}>
              <SeriesPatterns chart={chart} chartId={`${chartId}-legend`} />
              <Rect
                x={0.5}
                y={0.5}
                width={11}
                height={11}
                rx={2}
                fill={seriesFill(chart, `${chartId}-legend`, item.index)}
                stroke={item.color}
                strokeWidth={1}
              />
            </Svg>
          )}
          <Text style={[styles.legendLabel, { color: theme.textSecondary }]} numberOfLines={1}>
            {item.label}
          </Text>
        </View>
      ))}
    </View>
  );
}

/**
 * Native renderer for the `chart_data` payload (backend `chart` intent) —
 * counterpart of web's Recharts-based ChatChart, hand-rolled on
 * react-native-svg to avoid a heavy native chart dependency. Bar/line/area
 * with nice-tick y-axis and gridlines; pie/donut with slice arcs. No tooltips
 * (no meaningful touch analog for the small inline card).
 */
export function ChatChartCard({ data, theme }: { data: ChartData; theme: Theme }) {
  const [width, setWidth] = useState(0);
  const chartId = `chart${useId()}`;
  if (data.data.length === 0 || data.yKeys.length === 0) return null;
  const isPie = data.type === 'pie' || data.type === 'donut';

  return (
    <View
      style={[styles.card, { backgroundColor: theme.background, borderColor: theme.border }]}
      onLayout={(e) => setWidth(Math.round(e.nativeEvent.layout.width) - 2 * CARD_PADDING)}
      accessibilityLabel={data.title ? `Diagramm: ${data.title}` : 'Diagramm'}
    >
      {data.title ? (
        <Text style={[styles.title, { color: theme.text }]} numberOfLines={2}>
          {data.title}
        </Text>
      ) : null}
      {width > AXIS_LEFT + RIGHT_PAD &&
        (isPie ? (
          <PiePlot chart={data} width={width} theme={theme} />
        ) : (
          <CartesianPlot chart={data} width={width} theme={theme} chartId={chartId} />
        ))}
      <Legend chart={data} theme={theme} chartId={chartId} />
    </View>
  );
}

const CARD_PADDING = spacing.small;

const styles = StyleSheet.create({
  card: {
    marginTop: spacing.xsmall,
    borderWidth: 1,
    borderRadius: borderRadius.medium,
    padding: CARD_PADDING,
  },
  title: {
    ...chatType.chatTitle,
    fontWeight: '600',
    marginBottom: spacing.xsmall,
  },
  legend: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xsmall,
    marginTop: spacing.xsmall,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xxsmall,
    maxWidth: '48%',
  },
  legendLabel: {
    ...chatType.chatMicro,
    flexShrink: 1,
  },
});
