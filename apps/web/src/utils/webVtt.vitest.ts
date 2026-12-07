import { describe, expect, it } from 'vitest';

import { segmentsToVtt } from './webVtt';

describe('segmentsToVtt', () => {
  it('formats cues as HH:MM:SS.mmm', () => {
    const vtt = segmentsToVtt([
      { startTime: 0, endTime: 1.5, text: 'Hallo' },
      { startTime: 3661.25, endTime: 3662, text: 'Welt' },
    ]);
    expect(vtt).toBe(
      'WEBVTT\n\n00:00:00.000 --> 00:00:01.500\nHallo\n\n01:01:01.250 --> 01:01:02.000\nWelt\n'
    );
  });

  it('rounds to milliseconds and never emits a zero-length cue', () => {
    const vtt = segmentsToVtt([{ startTime: 1.00049, endTime: 1.00049, text: 'x' }]);
    expect(vtt).toContain('00:00:01.000 --> 00:00:01.100');
  });

  it('escapes "-->" and drops blank lines inside the text', () => {
    const vtt = segmentsToVtt([{ startTime: 0, endTime: 1, text: 'a --> b\n\n  \nc' }]);
    expect(vtt).toContain('\na → b\nc\n');
    expect(vtt).not.toMatch(/\n\n\n/);
  });

  it('skips segments without text', () => {
    const vtt = segmentsToVtt([
      { startTime: 0, endTime: 1, text: '   ' },
      { startTime: 1, endTime: 2, text: 'ok' },
    ]);
    expect(vtt?.match(/-->/g)).toHaveLength(1);
  });

  it('returns null for no segments or only empty text', () => {
    expect(segmentsToVtt([])).toBeNull();
    expect(segmentsToVtt([{ startTime: 0, endTime: 1, text: ' ' }])).toBeNull();
  });
});
