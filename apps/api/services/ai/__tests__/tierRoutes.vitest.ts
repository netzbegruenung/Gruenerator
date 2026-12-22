/**
 * The named routes in tierRoutes.ts are the one place that says which model a
 * tier runs and who stands in. These tests pin that every table reads them and
 * that Mistral Large 4 (removed from the routing on 19.12.2026) cannot come back
 * through a lane, a chain or a picker entry.
 */
import { describe, expect, it } from 'vitest';

import {
  AVAILABLE_MODELS,
  loopLaneTargets,
  LEGACY_MODEL_ALIASES,
  resolveModelTuple,
} from '../../../routes/chat/agents/providers.js';
import {
  LOOP_SYNTH_FALLBACK,
  UNIFIED_GEMMA_CHAIN,
  UNIFIED_LANE_FALLBACKS,
} from '../../../routes/chat/agents/autoPolicy.js';
import { GEMMA_31B_PRIMARY } from '../gemmaHosts.js';
import { INTERMEDIATE_LANES } from '../intermediateLanes.js';
import { AI_LANES, GENERIC_FALLBACK, laneFallback, laneTarget, type LaneId } from '../lanes.js';
import { MISTRAL_5_FLASH, MISTRAL_5_NANO } from '../models.js';
import { getDefaultModel } from '../providers.js';
import {
  BALANCED_ROUTE,
  ECO_ROUTE,
  PANDA_ROUTE,
  SPEED_ROUTE,
  TEST_ROUTE,
  ULTRA_ROUTE,
} from '../tierRoutes.js';

const LARGE = /mistral-large/;
const ROUTES = { ULTRA_ROUTE, BALANCED_ROUTE, SPEED_ROUTE, ECO_ROUTE };

const stages = (route: { fallback: readonly { provider: string; model: string }[] }) =>
  route.fallback.map((s) => `${s.provider}/${s.model}`);

describe('the named routes', () => {
  it('Ultra is Mistral 5 Flash with Gemma on both hosts behind it', () => {
    expect(ULTRA_ROUTE.model).toBe(MISTRAL_5_FLASH.model);
    expect(stages(ULTRA_ROUTE)).toEqual(['melious/gemma-4-31b:balanced', 'cortecs/gemma-4-31b-it']);
  });

  it('Balanced is Gemma `:balanced`, then Cortecs and Nano last', () => {
    expect(BALANCED_ROUTE.provider).toBe(GEMMA_31B_PRIMARY.provider);
    expect(BALANCED_ROUTE.model).toBe(GEMMA_31B_PRIMARY.model);
    expect(stages(BALANCED_ROUTE)).toEqual([
      'cortecs/gemma-4-31b-it',
      `mistral/${MISTRAL_5_NANO.model}`,
    ]);
  });

  // Melious rejects every `:speed` request since 22.12.2026 (#6876).
  it('no route falls back to Gemma `:speed`', () => {
    for (const [name, route] of Object.entries({ ...ROUTES, PANDA_ROUTE, TEST_ROUTE })) {
      expect(stages(route), name).not.toContain('melious/gemma-4-31b:speed');
    }
  });

  it('no route repeats a target within its own chain', () => {
    for (const [name, route] of Object.entries(ROUTES)) {
      const all = [`${route.provider}/${route.model}`, ...stages(route)];
      expect(new Set(all).size, name).toBe(all.length);
    }
  });

  it('the picker tiers read the routes', () => {
    expect(AVAILABLE_MODELS['gruenerator-ultra']).toMatchObject({
      provider: ULTRA_ROUTE.provider,
      model: ULTRA_ROUTE.model,
    });
    expect(AVAILABLE_MODELS['gruenerator-speed']).toMatchObject({
      provider: SPEED_ROUTE.provider,
      model: SPEED_ROUTE.model,
    });
    expect(AVAILABLE_MODELS['gruenerator-medium']).toMatchObject({
      provider: BALANCED_ROUTE.provider,
      model: BALANCED_ROUTE.model,
    });
  });

  it('the precise lane of the auto policy and the F0 picker ids run on Ultra', async () => {
    for (const id of ['mistral-medium-3.5', 'mistral-large', 'mistral-medium']) {
      const tuple = await resolveModelTuple(id, 'test');
      expect(tuple, id).toMatchObject({ provider: ULTRA_ROUTE.provider, model: ULTRA_ROUTE.model });
    }
    // F0 alias stays a way in.
    expect(LEGACY_MODEL_ALIASES['mistral-medium']).toBe('mistral-large');
  });

  it('`compute` is the Ultra route, `default` and the provider default are Speed', () => {
    expect(INTERMEDIATE_LANES.compute).toBe(ULTRA_ROUTE);
    expect(AI_LANES.default).toBe(SPEED_ROUTE);
    expect(getDefaultModel('mistral')).toBe(SPEED_ROUTE.model);
  });
});

describe('Mistral Large 4 is out of the routing', () => {
  const targets: Record<string, string[]> = {};
  for (const id of Object.keys(AI_LANES)) {
    const lane = id as LaneId;
    targets[`lane ${id}`] = [
      laneTarget(lane, {}, {}).model ?? '',
      ...laneFallback(lane).map((s) => s.model),
    ];
  }
  for (const [id, config] of Object.entries(INTERMEDIATE_LANES)) {
    targets[`intermediate ${id}`] = [config.model, ...config.fallback.map((s) => s.model)];
  }
  for (const [id, config] of Object.entries(AVAILABLE_MODELS)) {
    targets[`picker ${id}`] = [config.model];
  }
  targets['GENERIC_FALLBACK'] = GENERIC_FALLBACK.map((s) => s.model);
  targets['UNIFIED_GEMMA_CHAIN'] = UNIFIED_GEMMA_CHAIN.map((s) => s.model);
  targets['UNIFIED_LANE_FALLBACKS'] = UNIFIED_LANE_FALLBACKS.map((s) => s.model);
  targets['LOOP_SYNTH_FALLBACK'] = [LOOP_SYNTH_FALLBACK.model];
  for (const [name, route] of Object.entries(ROUTES)) {
    targets[name] = [route.model, ...route.fallback.map((s) => s.model)];
  }

  it.each(Object.entries(targets))('%s names no mistral-large model', (_name, models) => {
    for (const model of models) expect(model).not.toMatch(LARGE);
  });

  it('Nano is the last stage behind Gemma in every chain that had Large 4 there', () => {
    const nano = `mistral/${MISTRAL_5_NANO.model}`;
    expect(`${LOOP_SYNTH_FALLBACK.provider}/${LOOP_SYNTH_FALLBACK.model}`).toBe(nano);
    expect(GENERIC_FALLBACK.at(-1)).toMatchObject({
      provider: 'mistral',
      model: MISTRAL_5_NANO.model,
    });
    expect(stages({ fallback: INTERMEDIATE_LANES.heavy.fallback }).at(-1)).toBe(nano);
    expect(stages({ fallback: INTERMEDIATE_LANES.pruefung.fallback }).at(-1)).toBe(nano);
    expect(UNIFIED_GEMMA_CHAIN.at(-1)).toMatchObject({ model: MISTRAL_5_NANO.model });
  });
});

describe('the loop chain follows the route (Cortecs is skipped, decision 05.11.2026)', () => {
  const chain = (route: { provider: string; model: string }) =>
    loopLaneTargets(route.provider, route.model).map((t) => `${t.provider}/${t.model}`);

  it('Ultra: Flash, then Gemma `:balanced`', () => {
    expect(chain(ULTRA_ROUTE)).toEqual([
      `mistral/${MISTRAL_5_FLASH.model}`,
      'melious/gemma-4-31b:balanced',
    ]);
  });

  it('Speed and Panda end on Gemma `:balanced`', () => {
    expect(chain(SPEED_ROUTE)).toEqual([
      `mistral/${MISTRAL_5_NANO.model}`,
      'melious/gemma-4-31b:balanced',
    ]);
    expect(chain(PANDA_ROUTE)).toEqual([
      `melious/${PANDA_ROUTE.model}`,
      'melious/glm-5.3',
      'melious/gemma-4-31b:balanced',
    ]);
  });

  it('the Gemma ladder is the Balanced route without its Cortecs stage', () => {
    expect(UNIFIED_GEMMA_CHAIN.map((s) => `${s.provider}/${s.model}`)).toEqual([
      'melious/gemma-4-31b:balanced',
      `mistral/${MISTRAL_5_NANO.model}`,
    ]);
  });

  it('a lane without a route of its own gets the shared `:balanced` behind it', () => {
    expect(loopLaneTargets('cortecs', 'gemma-4-31b-it').map((t) => t.model)).toEqual([
      'gemma-4-31b-it',
      'gemma-4-31b:balanced',
    ]);
  });

  it('the generic fallback is the Balanced route, one stage per contract partner', () => {
    expect(GENERIC_FALLBACK.map((s) => `${s.provider}/${s.model}`)).toEqual([
      'melious/gemma-4-31b:balanced',
      'cortecs/gemma-4-31b-it',
      `mistral/${MISTRAL_5_NANO.model}`,
    ]);
  });
});
