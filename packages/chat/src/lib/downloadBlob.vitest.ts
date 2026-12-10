import { describe, expect, it } from 'vitest';

import { mimeFromFilename } from './downloadBlob';

describe('mimeFromFilename', () => {
  it('serves a calendar export as text/calendar, so phones open it in the calendar', () => {
    expect(mimeFromFilename('termine.ics')).toBe('text/calendar');
  });

  it('falls back to octet-stream for unknown extensions', () => {
    expect(mimeFromFilename('daten.xyz')).toBe('application/octet-stream');
  });
});
