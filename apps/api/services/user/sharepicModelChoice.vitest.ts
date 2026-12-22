import { beforeEach, describe, expect, it, vi } from 'vitest';

const getProfileById = vi.hoisted(() => vi.fn());
vi.mock('./ProfileService.js', () => ({ getProfileService: () => ({ getProfileById }) }));

import { sharepicModelOf } from './sharepicModelChoice.js';

beforeEach(() => {
  getProfileById.mockReset();
});

const withModel = (model: unknown) =>
  getProfileById.mockResolvedValue({ user_defaults: { sharepic: { model } } });

describe('sharepicModelOf', () => {
  it('drafts with Mistral 5 Flash unless the person chose otherwise', async () => {
    getProfileById.mockResolvedValue({ user_defaults: {} });
    expect((await sharepicModelOf('u1')).ref).toEqual({
      provider: 'mistral',
      model: 'mistral-5-flash',
    });
    expect((await sharepicModelOf(null)).id).toBe('mistral-flash');
  });

  it('takes the chosen model, with a rescue of another family', async () => {
    withModel('gemma-speed');
    const model = await sharepicModelOf('u1');
    expect(model.ref.model).toBe('gemma-4-31b:speed');
    expect(model.rescue.provider).toBe('mistral');
  });

  it('falls back on a retired id and on an unreadable profile', async () => {
    withModel('gone');
    expect((await sharepicModelOf('u1')).id).toBe('mistral-flash');
    getProfileById.mockRejectedValue(new Error('db down'));
    expect((await sharepicModelOf('u1')).id).toBe('mistral-flash');
  });
});
