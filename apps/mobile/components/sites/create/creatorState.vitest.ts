import { describe, expect, it } from 'vitest';

import {
  applySketch,
  EMPTY_CREATOR_STATE,
  mergeSketch,
  previewMessages,
  showsYesNo,
} from './creatorState';

describe('creator state', () => {
  it('mergeSketch behält frühere Felder und nimmt die Frage nur aus dem letzten Aufruf', () => {
    const first = mergeSketch({}, { name: 'Anna', kopf: 'karte', frage: 'kopf' });
    expect(first).toEqual({ name: 'Anna', kopf: 'karte', frage: 'kopf' });
    expect(mergeSketch(first, { blog: true })).toEqual({ name: 'Anna', kopf: 'karte', blog: true });
  });

  it('previewMessages schickt erst die Skizze, dann die angelegte Website', () => {
    expect(previewMessages(EMPTY_CREATOR_STATE)).toEqual([]);
    expect(
      previewMessages({ sketch: { name: 'Anna' }, created: { adresse: 'anna' }, sketchIds: [] })
    ).toEqual([
      { type: 'SITE_PREVIEW_SKETCH', detail: { name: 'Anna' } },
      { type: 'SITE_PREVIEW_CREATED', detail: { adresse: 'anna' } },
    ]);
  });

  it('applySketch nimmt jeden site_skizze-Aufruf nur einmal: ein neu gezeichneter alter überschreibt nichts', () => {
    const a = applySketch(EMPTY_CREATOR_STATE, 'call-1', { kopf: 'vollbild', frage: 'kopf' });
    const b = applySketch(a, 'call-2', { kopf: 'portrait' });
    expect(b.sketch).toEqual({ kopf: 'portrait' });
    // Row scrolled out and back in: the first card mounts again with its old args.
    expect(applySketch(b, 'call-1', { kopf: 'vollbild', frage: 'kopf' })).toBe(b);
  });

  it('showsYesNo nur bei offener Frage und nie, wenn die Website schon angelegt ist', () => {
    expect(showsYesNo(EMPTY_CREATOR_STATE)).toBe(false);
    const asking = applySketch(EMPTY_CREATOR_STATE, 'c', { frage: 'blog', blog: true });
    expect(showsYesNo(asking)).toBe(true);
    expect(showsYesNo({ ...asking, created: { adresse: 'anna' } })).toBe(false);
  });
});
