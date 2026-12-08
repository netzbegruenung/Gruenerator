import { describe, expect, it } from 'vitest';

import { buildChartData } from '../ai/buildChartData.js';

import { buildChartSvg, niceTicks } from './chartSvg.js';

const table = [
  ['Partei', 'Stimmen', 'Vorjahr'],
  ['Grüne', 120, 100],
  ['SPD', 95, 110],
  ['CDU', 140, 130],
];

const count = (svg: string, cls: string) => svg.split(`class="${cls}"`).length - 1;

describe('buildChartSvg', () => {
  it('draws one bar per category and series, with title and legend inside the SVG', () => {
    const svg = buildChartSvg(buildChartData(table, 'bar', 'Stimmen 2026'));
    expect(count(svg, 'bar')).toBe(6);
    expect(svg).toContain('Stimmen 2026');
    // Legend lives in the SVG (Recharts would put it in an HTML wrapper).
    expect(svg).toContain('>Stimmen<');
    expect(svg).toContain('>Vorjahr<');
    expect(svg).toContain('>Grüne<');
  });

  it('scales bar heights to the values', () => {
    const svg = buildChartSvg(
      buildChartData(
        table.map((r) => r.slice(0, 2)),
        'bar',
        ''
      )
    );
    const heights = [...svg.matchAll(/class="bar"[^>]*height="([\d.]+)"/g)].map((m) =>
      Number(m[1])
    );
    expect(heights).toHaveLength(3);
    // 120 : 95 : 140
    expect(heights[0]! / heights[2]!).toBeCloseTo(120 / 140, 5);
    expect(heights[1]! / heights[2]!).toBeCloseTo(95 / 140, 5);
  });

  it('draws one line per series for line and area charts', () => {
    expect(count(buildChartSvg(buildChartData(table, 'line', '')), 'series')).toBe(2);
    const area = buildChartSvg(buildChartData(table, 'area', ''));
    expect(count(area, 'series')).toBe(2);
    expect(area).toContain('<polygon');
  });

  it('gives every line its own pattern, in the plot and in the legend', () => {
    const svg = buildChartSvg(buildChartData(table, 'line', ''));
    const series = [...svg.matchAll(/class="series"[^>]*?(stroke-dasharray="[^"]+")?\/>/g)];
    expect(series).toHaveLength(2);
    expect(series[0]![1]).toBeUndefined();
    expect(series[1]![1]).toBe('stroke-dasharray="6 3"');
    // Legend sample for the second series carries the same pattern.
    expect(svg).toMatch(/<line [^>]*stroke-dasharray="6 3"/);
  });

  it('draws one slice per category for pie and donut, labels in the legend', () => {
    const pie = buildChartSvg(buildChartData(table, 'pie', ''));
    expect(count(pie, 'slice')).toBe(3);
    expect(pie).toContain('>CDU<');
    // Donut slices are ring segments: two arcs each.
    const donut = buildChartSvg(buildChartData(table, 'donut', ''));
    const firstSlice = /class="slice" d="([^"]+)"/.exec(donut)![1]!;
    expect(firstSlice.match(/A/g)).toHaveLength(2);
  });

  it('draws a full disc when one slice holds everything (an arc cannot)', () => {
    const svg = buildChartSvg(
      buildChartData(
        [
          ['x', 'n'],
          ['a', 5],
          ['b', 0],
        ],
        'pie',
        ''
      )
    );
    expect(svg).toContain('<circle class="slice"');
  });

  it('handles negative values with bars on both sides of zero', () => {
    const svg = buildChartSvg(
      buildChartData(
        [
          ['Monat', 'Saldo'],
          ['Jan', 50],
          ['Feb', -30],
        ],
        'bar',
        ''
      )
    );
    expect(count(svg, 'bar')).toBe(2);
    // The axis reaches below zero for the negative bar.
    expect(svg).toContain('>-40<');
  });

  it('escapes markup in labels', () => {
    const svg = buildChartSvg(
      buildChartData(
        [
          ['<b>', 'A & B'],
          ['x<y', 1],
        ],
        'bar',
        '"T"'
      )
    );
    expect(svg).not.toContain('<b>');
    expect(svg).toContain('A &amp; B');
    expect(svg).toContain('x&lt;y');
    expect(svg).toContain('&quot;T&quot;');
  });

  it('shows a placeholder instead of an empty plot', () => {
    expect(buildChartSvg(buildChartData([['nur Kopf']], 'bar', ''))).toContain(
      'Keine Diagrammdaten'
    );
  });
});

describe('niceTicks', () => {
  it('covers the range with round steps and always includes 0', () => {
    expect(niceTicks(95, 140)).toEqual([0, 50, 100, 150]);
    expect(niceTicks(-30, 50)).toEqual([-40, -20, 0, 20, 40, 60]);
    expect(niceTicks(0.1, 0.3)).toEqual([0, 0.1, 0.2, 0.3]);
  });
});
