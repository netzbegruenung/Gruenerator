import { describe, expect, it } from 'vitest';

import { proxyArgs } from '../proxy.js';

describe('proxyArgs', () => {
  it('levels the sound without a denoiser', () => {
    // afftdn ate the quieter half of the voice; the render takes its sound from here.
    const af = proxyArgs('/in.mp4', '/out.mp4');
    const filter = af[af.indexOf('-af') + 1];
    expect(filter).toContain('loudnorm=I=-14');
    expect(filter).not.toMatch(/afftdn|anlmdn|arnndn/);
  });
});
