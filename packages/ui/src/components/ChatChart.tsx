import * as React from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  XAxis,
  YAxis,
} from 'recharts';

import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  seriesDash,
  seriesFill,
  seriesPatternDefs,
  type ChartConfig,
} from './chart';

/**
 * Data shape emitted by the chat backend as a ```chart fenced JSON block
 * (mirrors `ChartData` in the API's ChatGraph types). Rendered both while a
 * message streams and when a thread is reloaded — the block lives in the
 * persisted message text, so there is a single render path for both.
 */
export interface ChatChartData {
  type: 'bar' | 'line' | 'area' | 'pie' | 'donut';
  title?: string;
  data: Array<Record<string, string | number>>;
  xKey: string;
  yKeys: string[];
  /** In draw order; the caller fills them (`chartForDisplay` in contracts). */
  colors: string[];
  /** bar/area: stack the series. */
  stacked?: boolean;
  /** bar/area: stack and normalise each x position to 100 %. */
  percent?: boolean;
  /** Footnote under the chart: source, caveat. */
  note?: string;
}

/** Direct label per slice (WCAG 1.4.1): the name sits at the slice, not only in the legend. */
const pieSliceLabel = (props: { name?: string | number; percent?: number }) =>
  `${props.name ?? ''} ${Math.round((props.percent ?? 0) * 100)} %`;

const percentTick = (value: number) => `${Math.round(value * 100)} %`;

export function ChatChart({ data }: { data: ChatChartData }) {
  const { colors } = data;

  const seriesConfig: ChartConfig = {};
  data.yKeys.forEach((key, i) => {
    seriesConfig[key] = { label: key, color: colors[i % colors.length] };
  });

  const chartId = `chart-${React.useId().replace(/:/g, '')}`;
  const chart = renderChart(data, colors, seriesConfig, chartId);
  if (!chart) return null;

  return (
    <figure className="my-3 rounded-2xl border border-border/60 bg-background p-4 dark:bg-popover">
      {data.title ? (
        <figcaption className="mb-2 text-sm font-semibold text-foreground">{data.title}</figcaption>
      ) : null}
      {chart}
      {data.note ? <p className="mt-2 text-xs text-foreground-muted">{data.note}</p> : null}
      <ChartDataTable data={data} />
    </figure>
  );
}

/**
 * Die Werte hinter dem Diagramm als Tabelle (WCAG 1.1.1): ein gezeichnetes
 * Diagramm sagt einem Screenreader nur einzelne Punkte an, und Farben
 * unterscheiden die Reihen nicht für alle. Eingeklappt, damit die Antwort
 * kurz bleibt (#6269).
 */
function ChartDataTable({ data }: { data: ChatChartData }) {
  const columns = [data.xKey, ...data.yKeys];
  return (
    <details className="mt-2 text-sm">
      <summary className="cursor-pointer text-foreground-muted hover:text-foreground">
        Daten als Tabelle
      </summary>
      <div className="mt-2 overflow-x-auto">
        <table className="w-full border-collapse text-left">
          {data.title ? <caption className="sr-only">{data.title}</caption> : null}
          <thead>
            <tr>
              {columns.map((key) => (
                <th key={key} scope="col" className="border border-border px-2 py-1 font-semibold">
                  {key}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.data.map((row, i) => (
              <tr key={`${String(row[data.xKey])}-${i}`}>
                <th scope="row" className="border border-border px-2 py-1 font-normal">
                  {String(row[data.xKey] ?? '')}
                </th>
                {data.yKeys.map((key) => (
                  <td key={key} className="border border-border px-2 py-1 tabular-nums">
                    {formatCell(row[key])}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

function formatCell(value: string | number | undefined): string {
  if (typeof value === 'number') return value.toLocaleString('de-DE');
  return value ?? '';
}

function renderChart(
  data: ChatChartData,
  colors: string[],
  seriesConfig: ChartConfig,
  chartId: string
): React.ReactElement | null {
  if (data.type === 'pie' || data.type === 'donut') {
    const valueKey = data.yKeys[0];
    if (!valueKey) return null;
    const sliceConfig: ChartConfig = {};
    data.data.forEach((row, i) => {
      const name = String(row[data.xKey]);
      sliceConfig[name] = { label: name, color: colors[i % colors.length] };
    });
    return (
      <ChartContainer id={chartId.slice(6)} config={sliceConfig} className="min-h-[240px] w-full">
        <PieChart>
          <ChartTooltip content={<ChartTooltipContent hideLabel />} />
          <Pie
            data={data.data}
            dataKey={valueKey}
            nameKey={data.xKey}
            innerRadius={data.type === 'donut' ? 60 : 0}
            stroke="var(--background, #fff)"
            strokeWidth={2}
            label={pieSliceLabel}
            labelLine
          >
            {data.data.map((_, i) => (
              <Cell key={i} fill={colors[i % colors.length]} />
            ))}
          </Pie>
          <ChartLegend content={<ChartLegendContent nameKey={data.xKey} />} />
        </PieChart>
      </ChartContainer>
    );
  }

  const showLegend = data.yKeys.length > 1;
  const stackId = data.stacked || data.percent ? 'stack' : undefined;
  const stackOffset = data.percent ? ('expand' as const) : undefined;
  const yTickFormatter = data.percent ? percentTick : undefined;

  if (data.type === 'line') {
    return (
      <ChartContainer id={chartId.slice(6)} config={seriesConfig} className="min-h-[240px] w-full">
        <LineChart accessibilityLayer data={data.data}>
          <CartesianGrid vertical={false} />
          <XAxis dataKey={data.xKey} tickLine={false} axisLine={false} tickMargin={8} />
          <YAxis tickLine={false} axisLine={false} tickMargin={8} width={40} />
          <ChartTooltip content={<ChartTooltipContent />} />
          {showLegend ? <ChartLegend content={<ChartLegendContent />} /> : null}
          {data.yKeys.map((key, i) => (
            <Line
              key={key}
              dataKey={key}
              type="monotone"
              stroke={`var(--color-${key})`}
              strokeWidth={2}
              strokeDasharray={seriesDash(i)}
              dot={false}
            />
          ))}
        </LineChart>
      </ChartContainer>
    );
  }

  if (data.type === 'area') {
    return (
      <ChartContainer id={chartId.slice(6)} config={seriesConfig} className="min-h-[240px] w-full">
        <AreaChart accessibilityLayer data={data.data} stackOffset={stackOffset}>
          <CartesianGrid vertical={false} />
          <XAxis dataKey={data.xKey} tickLine={false} axisLine={false} tickMargin={8} />
          <YAxis
            tickLine={false}
            axisLine={false}
            tickMargin={8}
            width={40}
            tickFormatter={yTickFormatter}
          />
          <ChartTooltip content={<ChartTooltipContent />} />
          {showLegend ? <ChartLegend content={<ChartLegendContent />} /> : null}
          {seriesPatternDefs(chartId, data.yKeys)}
          {data.yKeys.map((key, i) => (
            <Area
              key={key}
              dataKey={key}
              type="monotone"
              stroke={`var(--color-${key})`}
              strokeWidth={2}
              strokeDasharray={seriesDash(i)}
              fill={seriesFill(chartId, i, key)}
              fillOpacity={stackId ? 0.8 : 0.5}
              stackId={stackId}
            />
          ))}
        </AreaChart>
      </ChartContainer>
    );
  }

  // bar (default)
  return (
    <ChartContainer id={chartId.slice(6)} config={seriesConfig} className="min-h-[240px] w-full">
      <BarChart accessibilityLayer data={data.data} stackOffset={stackOffset}>
        <CartesianGrid vertical={false} />
        <XAxis dataKey={data.xKey} tickLine={false} axisLine={false} tickMargin={8} />
        <YAxis
          tickLine={false}
          axisLine={false}
          tickMargin={8}
          width={40}
          tickFormatter={yTickFormatter}
        />
        <ChartTooltip content={<ChartTooltipContent />} />
        {showLegend ? <ChartLegend content={<ChartLegendContent />} /> : null}
        {seriesPatternDefs(chartId, data.yKeys)}
        {data.yKeys.map((key, i) => (
          <Bar
            key={key}
            dataKey={key}
            fill={seriesFill(chartId, i, key)}
            stroke={`var(--color-${key})`}
            strokeWidth={1}
            radius={stackId ? 0 : 4}
            stackId={stackId}
          />
        ))}
      </BarChart>
    </ChartContainer>
  );
}
