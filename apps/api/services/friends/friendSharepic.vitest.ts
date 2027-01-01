import { describe, expect, it } from 'vitest';

import { sharepicVariantCall } from '../../routes/chat/services/sharepicToolCalls.js';

import { sharepicToolCall } from './friendSharepic.js';

import type { SharepicVariant } from '@gruenerator/contracts';

describe('friend sharepic', () => {
  it('is persisted in the shape every reader of the thread sharepic finds', () => {
    const variant = { id: 'v1', canvasType: 'freeform', initialProps: {} } as SharepicVariant;
    const call = sharepicToolCall(variant, 'Klimageld jetzt');
    expect(sharepicVariantCall([{ toolName: 'social_posts_lesen', result: null }, call])).toBe(
      call
    );
    expect(call.result.variants).toEqual([variant]);
  });
});
