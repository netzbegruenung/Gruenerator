import { TIER_VARIANTS } from '@gruenerator/shared/models';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../energy/nowtricity.js', () => ({
  currentGridIntensity: vi.fn(async () => null),
}));

import {
  AI_PROVIDERS,
  MODEL_COMPUTE,
  MODEL_PROVIDER,
  buildModelSites,
  computeLevel,
  gradeModel,
  impactOf,
} from './modelSites.js';

describe('MODEL_PROVIDER', () => {
  it('names a known provider for every selectable model', () => {
    const ids = new Set(AI_PROVIDERS.map((p) => p.id));
    for (const [tier, variants] of Object.entries(TIER_VARIANTS)) {
      for (const v of variants) {
        expect(ids.has(MODEL_PROVIDER[`${tier}:${v.id}`] ?? ''), `${tier}:${v.id}`).toBe(true);
      }
    }
  });
});

describe('impact and grades', () => {
  it('multiplies chip energy, PUE and grid, and grades a clean site best', async () => {
    const { models } = await buildModelSites();
    const eco = models.find((m) => m.variant === 'gemma-eco')!;
    expect(eco.impact.wh).toBe(0.7);
    // 0,7 Wh × PUE-Spanne 1,16–1,3 × 19,6 g/kWh
    expect(eco.impact.co2).toEqual({ low: 0.0159, high: 0.0178 });
    expect(eco.grades.overall).not.toBeNull();
  });

  it('charges a bigger model more on the same servers', async () => {
    const { models, providers } = await buildModelSites();
    const eco = models.find((m) => m.variant === 'gemma-eco')!;
    const servers = providers.find((p) => p.id === eco.provider)!;
    const bigger = { ...eco.compute, activeB: 55 };
    const impact = impactOf(servers, bigger);
    const grades = gradeModel(servers, bigger, impact);
    expect(impact.co2!.high).toBeGreaterThan(eco.impact.co2!.high);
    expect(grades.overall!).toBeGreaterThan(eco.grades.overall!);
    // die Einzelnoten gehören dem Rechenzentrum, nicht dem Modell
    expect(grades.co2).toBe(eco.grades.co2);
    expect(grades.water).toBe(eco.grades.water);
  });

  it('shows both ends when the country is open and grades the mean', async () => {
    const { models } = await buildModelSites();
    const elfe = models.find((m) => m.variant === 'bienenelfe')!;
    expect(elfe.grades.co2Range).not.toBeNull();
    expect(elfe.grades.co2Range!.best).toBeLessThan(elfe.grades.co2Range!.worst);
  });

  it('never invents a missing factor', async () => {
    const { models } = await buildModelSites();
    const speed = models.find((m) => m.variant === 'gemma-speed')!;
    const flash = models.find((m) => m.variant === 'mistral-flash')!;
    expect(speed.impact.co2).toBeNull();
    expect(speed.grades.water).toBe(1);
    expect(speed.grades.overall).toBeNull();
    expect([flash.grades.co2, flash.grades.water, flash.grades.overall]).toEqual([
      null,
      null,
      null,
    ]);
    expect(flash.grades.transparency).toBeGreaterThan(speed.grades.transparency);
  });
});

describe('buildModelSites', () => {
  it('rates image models on transparency only, BFL at the bottom', async () => {
    const { images } = await buildModelSites();
    expect(images.map((i) => i.id).sort()).toEqual(
      ['flux-klein', 'flux-max', 'flux-pro', 'regolo-image'].sort()
    );
    expect(images.find((i) => i.id === 'flux-pro')!.transparency).toBe(6);
    expect(images.find((i) => i.id === 'regolo-image')!.transparency).toBeLessThan(6);
  });

  it('has no live value without a key', async () => {
    const { providers } = await buildModelSites();
    expect(providers.find((p) => p.id === 'hetzner')?.regions).toEqual([
      { country: 'DE', live: null },
      { country: 'FI', live: null },
    ]);
  });
});

describe('compute level', () => {
  it('has compute facts for every selectable model', () => {
    for (const [tier, variants] of Object.entries(TIER_VARIANTS)) {
      for (const v of variants)
        expect(MODEL_COMPUTE[`${tier}:${v.id}`], `${tier}:${v.id}`).toBeDefined();
    }
  });

  it('levels compute by active parameters', async () => {
    expect(computeLevel(3.46)).toBe('very_low');
    expect(computeLevel(6.7)).toBe('low');
    expect(computeLevel(24.1)).toBe('medium');
    expect(computeLevel(30.7)).toBe('high');
    expect(computeLevel(55)).toBe('very_high');
    const { models } = await buildModelSites();
    const inkling = models.find((m) => m.variant === 'inkling-small');
    const gemma = models.find((m) => m.variant === 'gemma-speed');
    const flash = models.find((m) => m.variant === 'mistral-flash');
    expect(inkling!.compute.level).toBe('medium');
    expect(inkling!.grades.overall).toBeNull();
    expect(gemma!.compute.level).toBe('high');
    expect(flash!.compute).toMatchObject({ precision: null, level: 'medium', kind: 'unknown' });
    expect(flash!.grades.overall).toBeNull();
  });
});
