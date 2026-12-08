import { describe, expect, it, vi } from 'vitest';

// sheetCharts.ts pulls in the Univer drawing preset for its type augmentation;
// the spec helpers under test need none of it.
vi.mock('@univerjs/preset-sheets-drawing', () => ({}));

const { decodeChartSpec, encodeChartSpec } = await import('./sheetCharts.js');

describe('chart spec in the drawing name', () => {
  it('round-trips', () => {
    const spec = { range: 'A1:B4', chartType: 'pie' as const, title: 'Stimmen' };
    expect(decodeChartSpec(encodeChartSpec(spec))).toEqual(spec);
  });

  it('ignores plain images and damaged names', () => {
    expect(decodeChartSpec(undefined)).toBeNull();
    expect(decodeChartSpec('Foto.png')).toBeNull();
    expect(decodeChartSpec('gruenerator-chart:{kaputt')).toBeNull();
    expect(decodeChartSpec('gruenerator-chart:{"range":"A1:B2","chartType":"radar"}')).toBeNull();
    // Inherited Object.prototype names are not chart types.
    expect(
      decodeChartSpec('gruenerator-chart:{"range":"A1:B2","chartType":"toString"}')
    ).toBeNull();
  });
});
