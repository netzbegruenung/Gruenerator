import { describe, expect, it } from 'vitest';

import { reasoningForModel } from './reasoningLevels';

const none = { reasoning: {}, tierModels: {} };

describe('reasoningForModel', () => {
  it('reads „Ausgewogen“ under the key the server reads', () => {
    expect(reasoningForModel('auto', none)).toMatchObject({
      key: 'gruenerator-medium:gemma-balanced',
      level: { value: 'auto' },
    });
  });

  it('keeps one level per model behind a tier', () => {
    const saved = {
      reasoning: {
        'gruenerator-ultra:mistral-flash': 'on',
        'gruenerator-ultra:inkling-small': 'off',
      },
      tierModels: {},
    } as const;
    expect(reasoningForModel('gruenerator-ultra', saved).level?.label).toBe('Gründlich');
    expect(
      reasoningForModel('gruenerator-ultra', {
        ...saved,
        tierModels: { 'gruenerator-ultra': 'inkling-small' },
      }).level?.label
    ).toBe('Kurz');
  });

  it.each([
    ['gruenerator-speed', {}],
    ['gruenerator-speed', { 'gruenerator-speed': 'gemma-speed' }],
    ['gruenerator-small', { 'gruenerator-small': 'bienenelfe' }],
    ['gruenerator-test', {}],
  ])('%s with %j never thinks', (tier, tierModels) => {
    expect(reasoningForModel(tier, { reasoning: {}, tierModels }).level).toBeNull();
  });

  it('falls back to „Automatisch“ on a value it does not know', () => {
    const saved = { reasoning: { 'gruenerator-panda': 'max' as 'on' }, tierModels: {} };
    expect(reasoningForModel('gruenerator-panda', saved).level?.value).toBe('auto');
  });
});
