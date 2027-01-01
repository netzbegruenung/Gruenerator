import { TIER_VARIANTS } from '@gruenerator/core/models';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { getModelConfig, resolveModelTuple } from '../../routes/chat/agents/providers.js';

const { getProfileByIdMock } = vi.hoisted(() => ({
  getProfileByIdMock: vi.fn(async (_id: string): Promise<unknown> => null),
}));

vi.mock('./ProfileService.js', () => ({
  getProfileService: () => ({ getProfileById: getProfileByIdMock }),
}));

import { applyTierModelChoice, reasoningPreferenceOf } from './tierModelChoice.js';

function withChoices(tierModels: Record<string, unknown>) {
  getProfileByIdMock.mockResolvedValue({ user_defaults: { chat: { tierModels } } });
}

beforeEach(() => {
  getProfileByIdMock.mockReset();
  getProfileByIdMock.mockResolvedValue(null);
});

describe('applyTierModelChoice', () => {
  it('routes Speed to Gemma :speed when the person picked it', async () => {
    withChoices({ 'gruenerator-speed': 'gemma-speed' });
    const lane = await applyTierModelChoice('gruenerator-speed', 'u1');
    expect(lane).toBe('gruenerator-speed:gemma-speed');
    expect(getModelConfig(lane)).toMatchObject({ provider: 'melious', model: 'gemma-4-31b:speed' });
  });

  it('keeps the tier for the default, an unknown variant, no profile or no choice', async () => {
    withChoices({ 'gruenerator-speed': 'mistral-nano', 'gruenerator-ultra': 'gone' });
    expect(await applyTierModelChoice('gruenerator-speed', 'u1')).toBe('gruenerator-speed');
    expect(await applyTierModelChoice('gruenerator-ultra', 'u1')).toBe('gruenerator-ultra');
    getProfileByIdMock.mockResolvedValue(null);
    expect(await applyTierModelChoice('gruenerator-small', 'u1')).toBe('gruenerator-small');
  });

  it('leaves tiers without variants, auto and anonymous requests alone', async () => {
    withChoices({ 'gruenerator-panda': 'x' });
    expect(await applyTierModelChoice('gruenerator-panda', 'u1')).toBe('gruenerator-panda');
    expect(await applyTierModelChoice('auto', 'u1')).toBe('auto');
    expect(await applyTierModelChoice(undefined, 'u1')).toBeUndefined();
    expect(await applyTierModelChoice('gruenerator-speed', null)).toBe('gruenerator-speed');
    expect(getProfileByIdMock).not.toHaveBeenCalled();
  });

  it('falls back to the tier when the profile cannot be read', async () => {
    getProfileByIdMock.mockRejectedValue(new Error('db down'));
    expect(await applyTierModelChoice('gruenerator-ultra', 'u1')).toBe('gruenerator-ultra');
  });
});

describe('variant lanes', () => {
  it('registers every non-default variant with a stream fallback', async () => {
    for (const [tier, variants] of Object.entries(TIER_VARIANTS)) {
      for (const variant of variants.slice(1)) {
        const tuple = await resolveModelTuple(`${tier}:${variant.id}`, 't');
        expect(tuple, `${tier}:${variant.id}`).toMatchObject({
          provider: variant.provider,
          model: variant.model,
        });
        expect(tuple?.sibling, `${tier}:${variant.id} sibling`).toBeDefined();
      }
    }
  });
});

describe('reasoningPreferenceOf', () => {
  it('reads the setting of the model that answers, default variant included', async () => {
    getProfileByIdMock.mockResolvedValue({
      user_defaults: {
        chat: {
          reasoning: {
            'gruenerator-speed:mistral-nano': 'on',
            'gruenerator-speed:gemma-speed': 'off',
            'gruenerator-medium:gemma-balanced': 'on',
            'gruenerator-panda': 'off',
          },
        },
      },
    });
    expect(await reasoningPreferenceOf('u1', 'gruenerator-speed')).toBe('on');
    expect(await reasoningPreferenceOf('u1', 'gruenerator-speed:gemma-speed')).toBe('off');
    expect(await reasoningPreferenceOf('u1', 'auto')).toBe('on');
    expect(await reasoningPreferenceOf('u1', 'gruenerator-panda')).toBe('off');
    expect(await reasoningPreferenceOf('u1', 'gruenerator-ultra')).toBe('auto');
  });

  it('falls back to auto for an unknown value, a non-map, no profile or a DB error', async () => {
    getProfileByIdMock.mockResolvedValue({
      user_defaults: { chat: { reasoning: { 'gruenerator-speed:mistral-nano': 'loud' } } },
    });
    expect(await reasoningPreferenceOf('u1', 'gruenerator-speed')).toBe('auto');
    getProfileByIdMock.mockResolvedValue({ user_defaults: { chat: { reasoning: 'on' } } });
    expect(await reasoningPreferenceOf('u1', 'gruenerator-speed')).toBe('auto');
    getProfileByIdMock.mockRejectedValue(new Error('db down'));
    expect(await reasoningPreferenceOf('u1', 'gruenerator-speed')).toBe('auto');
    expect(await reasoningPreferenceOf(null, 'gruenerator-speed')).toBe('auto');
  });
});
