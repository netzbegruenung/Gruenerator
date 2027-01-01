import { describe, expect, it } from 'vitest';

import {
  audienceOfLocale,
  isReleasableSystemNotebook,
  releasableSystemNotebooks,
  splitNotebookIds,
} from './botNotebooks.js';

const ids = (audience: 'de-DE' | 'de-AT') => releasableSystemNotebooks(audience).map((n) => n.id);

describe('releasable system notebooks', () => {
  it('offers each audience its own country and the shared collections, never the other country', () => {
    expect(ids('de-DE')).toContain('gruene-de-system');
    expect(ids('de-DE')).not.toContain('gruene-at-system');
    expect(ids('de-AT')).toContain('gruene-at-system');
    expect(ids('de-AT')).not.toContain('gruene-de-system');
  });

  it('never offers agent-only, example or dormant collections', () => {
    for (const audience of ['de-DE', 'de-AT'] as const) {
      for (const id of ['ricarda-lang-tweets-system', 'examples-system', 'satzungen-system']) {
        expect(ids(audience)).not.toContain(id);
        expect(isReleasableSystemNotebook(id, audience)).toBe(false);
      }
    }
  });

  it('treats an unknown locale as de-DE and splits own from system ids in order', () => {
    expect(audienceOfLocale(null)).toBe('de-DE');
    expect(audienceOfLocale('de-AT')).toBe('de-AT');
    expect(splitNotebookIds(['a1b2', 'gruene-de-system', 'c3d4'])).toEqual({
      own: ['a1b2', 'c3d4'],
      system: ['gruene-de-system'],
    });
  });
});
