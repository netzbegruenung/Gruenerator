import { describe, expect, it } from 'vitest';

import { EMPTY_CREATOR_STATE, mergeSketch, previewMessages } from './creatorState';

describe('creator state', () => {
  it('mergeSketch behält frühere Felder und nimmt die Frage nur aus dem letzten Aufruf', () => {
    const first = mergeSketch({}, { name: 'Anna', kopf: 'karte', frage: 'kopf' });
    expect(first).toEqual({ name: 'Anna', kopf: 'karte', frage: 'kopf' });
    expect(mergeSketch(first, { blog: true })).toEqual({ name: 'Anna', kopf: 'karte', blog: true });
  });

  it('previewMessages schickt erst die Skizze, dann die angelegte Website', () => {
    expect(previewMessages(EMPTY_CREATOR_STATE)).toEqual([]);
    expect(previewMessages({ sketch: { name: 'Anna' }, created: { adresse: 'anna' } })).toEqual([
      { type: 'SITE_PREVIEW_SKETCH', detail: { name: 'Anna' } },
      { type: 'SITE_PREVIEW_CREATED', detail: { adresse: 'anna' } },
    ]);
  });
});
