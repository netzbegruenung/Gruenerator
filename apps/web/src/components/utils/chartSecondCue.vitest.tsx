import { render } from '@testing-library/react';
import { cloneElement, type ReactElement } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { SheetChartFloat } from '../../../../../packages/sheets/src/components/SheetChartFloat';
import { ChatChart, type ChatChartData } from '../../../../../packages/ui/src/components/ChatChart';
import { ListStrip } from '../../features/parteitage/stats/ListStrip';

import type * as React from 'react';
import type * as Recharts from 'recharts';

// jsdom has no layout, so ResponsiveContainer renders nothing; give it a fixed size.
// recharts also animates series in via rAF, so no bars/slices exist in the DOM here:
// wrap Bar/Area/Line/Pie with probes that record the props that carry the second cue.
vi.mock('recharts', async (importOriginal) => {
  const original = await importOriginal<typeof Recharts>();
  type P = Record<string, unknown>;
  const wrap = (Comp: React.ComponentType<P>, probe: (p: P) => ReactElement) => {
    const Wrapped = (p: P) => (
      <>
        <Comp {...p} />
        {probe(p)}
      </>
    );
    // recharts reads displayName-less children by type; keep the original's statics.
    return Object.assign(Wrapped, Comp);
  };
  return {
    ...original,
    ResponsiveContainer: ({ children }: { children: ReactElement }) =>
      cloneElement(children, { width: 600, height: 300 } as object),
    Bar: wrap(original.Bar as never, (p) => (
      <g data-probe="bar" data-key={String(p.dataKey)} data-fill={String(p.fill)} />
    )),
    Area: wrap(original.Area as never, (p) => (
      <g data-probe="area" data-key={String(p.dataKey)} data-dash={String(p.strokeDasharray)} />
    )),
    Line: wrap(original.Line as never, (p) => (
      <g data-probe="line" data-key={String(p.dataKey)} data-dash={String(p.strokeDasharray)} />
    )),
    Pie: wrap(original.Pie as never, (p) => (
      <g
        data-probe="pie"
        data-label={
          typeof p.label === 'function'
            ? (p.label as (x: unknown) => string)({ name: 'A', percent: 0.25 })
            : ''
        }
      />
    )),
  };
});

const probes = (c: HTMLElement, kind: string) =>
  [...c.querySelectorAll(`[data-probe="${kind}"]`)] as HTMLElement[];

const base: Omit<ChatChartData, 'type'> = {
  data: [
    { x: 'A', a: 3, b: 5, c: 2 },
    { x: 'B', a: 4, b: 1, c: 6 },
  ],
  xKey: 'x',
  yKeys: ['a', 'b', 'c'],
  colors: ['#005538', '#57ab27', '#e6007e'],
};

// WCAG 1.4.1: series must differ by more than colour.
describe('Diagramme tragen Bedeutung nicht nur über Farbe (1.4.1)', () => {
  it('ChatChart bar: Reihen 2 bis 3 haben ein Füllmuster, die Legende zeigt es', () => {
    const { container } = render(<ChatChart data={{ ...base, type: 'bar' }} />);
    expect(container.querySelectorAll('pattern')).toHaveLength(2);
    const fills = probes(container, 'bar').map((n) => n.dataset.fill);
    expect(fills[0]).toMatch(/^var\(--color-/);
    expect(fills[1]).toMatch(/^url\(#/);
    expect(fills[2]).toMatch(/^url\(#/);
    expect(new Set(fills).size).toBe(3);
    expect(container.querySelectorAll('.recharts-legend-wrapper rect[fill^="url(#"]')).toHaveLength(
      2
    );
  });

  it('ChatChart bar: ab der fünften Reihe bekommt jede Reihe ein eigenes Muster', () => {
    const keys = ['a', 'b', 'c', 'd', 'e', 'f'];
    const row = (x: string) => ({ x, ...Object.fromEntries(keys.map((k, i) => [k, i + 1])) });
    const { container } = render(
      <ChatChart
        data={{
          type: 'bar',
          data: [row('A'), row('B')],
          xKey: 'x',
          yKeys: keys,
          colors: ['#005538', '#57ab27', '#e6007e', '#ffe000', '#0ba1dd', '#8a2be2'],
        }}
      />
    );
    const fills = probes(container, 'bar').map((n) => n.dataset.fill);
    expect(new Set(fills).size).toBe(6);
    const ids = [...container.querySelectorAll('pattern')].map((n) => n.id);
    expect(new Set(ids).size).toBe(5);
    for (const fill of fills.slice(1)) expect(ids).toContain(fill?.slice(5, -1));
  });

  it('ChatChart area: jede Reihe hat ein eigenes Strichmuster', () => {
    const { container } = render(<ChatChart data={{ ...base, type: 'area' }} />);
    const dashes = probes(container, 'area').map((n) => n.dataset.dash);
    expect(new Set(dashes).size).toBe(3);
  });

  it('ChatChart pie: jede Scheibe trägt ihren Namen direkt', () => {
    const { container } = render(
      <ChatChart data={{ ...base, type: 'pie', yKeys: ['a'], colors: ['#005538', '#57ab27'] }} />
    );
    expect(probes(container, 'pie')[0]?.dataset.label).toBe('A 25 %');
  });

  it('Parteitag ListStrip: Herkunft unterscheidet sich durch Muster, nicht nur Farbe', () => {
    const { container } = render(
      <ListStrip
        blocks={[{ block: '1-5', kreisfreieStadt: 2, kreis: 2, ohne: 1 }]}
        onArea={() => {}}
      />
    );
    expect(container.querySelectorAll('pattern')).toHaveLength(2);
    expect(new Set(probes(container, 'bar').map((n) => n.dataset.fill)).size).toBe(3);
    expect(container.querySelectorAll('.recharts-legend-wrapper rect[fill^="url(#"]')).toHaveLength(
      2
    );
  });

  it('Sheets-Diagramm: Linien gestrichelt, Balken gemustert, Kuchen beschriftet', () => {
    const rows = [
      { x: 'A', a: 3, b: 5 },
      { x: 'B', a: 4, b: 1 },
    ];
    const mk = (chartType: string) =>
      ({ chartType, categoryKey: 'x', seriesKeys: ['a', 'b'], rows }) as never;
    const line = render(<SheetChartFloat data={mk('line')} />).container;
    expect(new Set(probes(line, 'line').map((n) => n.dataset.dash)).size).toBe(2);
    const bar = render(<SheetChartFloat data={mk('bar')} />).container;
    expect(bar.querySelectorAll('pattern')).toHaveLength(1);
    expect(new Set(probes(bar, 'bar').map((n) => n.dataset.fill)).size).toBe(2);
    const pie = render(<SheetChartFloat data={mk('pie')} />).container;
    expect(probes(pie, 'pie')[0]?.dataset.label).toBe('A 25 %');
  });
});
