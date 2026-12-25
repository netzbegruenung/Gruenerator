import { describe, expect, it, vi } from 'vitest';

vi.mock('../../database/services/PostgresService.js', () => ({ getPostgresInstance: vi.fn() }));
vi.mock('../../database/services/DrizzleService.js', () => ({ getDrizzleInstance: vi.fn() }));

const { rowFootprint } = await import('./adminEnergyStats.js');
const { estimateFootprint } = await import('./energyFootprint.js');

const base = {
  day: '2026-12-01',
  feature: 'chat',
  provider: 'melious',
  model: 'gemma-4-31b:balanced',
  unit: 'tokens',
  requests: 10,
  inputTokens: 100_000,
  cachedInputTokens: 40_000,
  outputTokens: 5_000,
  ops: 0,
  energyWms: 0,
  emissionsUg: 0,
  measuredRequests: 0,
  measuredInputTokens: 0,
  measuredOutputTokens: 0,
};

describe('rowFootprint', () => {
  it('estimates an unmeasured row like the transparency page does', () => {
    const expected = estimateFootprint({
      provider: base.provider,
      model: base.model,
      requests: 10,
      inputTokens: 100_000,
      outputTokens: 5_000,
    });
    expect(rowFootprint(base)).toEqual({
      energyWms: expected?.energyWms,
      emissionsUg: expected?.emissionsUg,
    });
  });

  it('keeps the measured part and estimates only the remainder', () => {
    const rest = estimateFootprint({
      provider: base.provider,
      model: base.model,
      requests: 4,
      inputTokens: 40_000,
      outputTokens: 2_000,
    });
    const row = {
      ...base,
      energyWms: 1_000_000,
      emissionsUg: 500,
      measuredRequests: 6,
      measuredInputTokens: 60_000,
      measuredOutputTokens: 3_000,
    };
    expect(rowFootprint(row)).toEqual({
      energyWms: 1_000_000 + (rest?.energyWms ?? 0),
      emissionsUg: 500 + (rest?.emissionsUg ?? 0),
    });
  });

  it('values units without a footprint at zero', () => {
    expect(rowFootprint({ ...base, unit: 'searches', ops: 3 })).toEqual({
      energyWms: 0,
      emissionsUg: 0,
    });
  });
});
