import { describe, expect, it } from 'vitest';

import { parseGpu, parsePhaseSummary, parseProgressLine } from './cliOutput.js';

// Echte Zeile aus dem Docker-Lauf vom 07.12.2026 (2 CPUs, Software-Rendering).
const SUMMARY =
  'screenshot capture · software gpu · compile 2.2s · extract 1m 22.5s · audio 4.6s · probe 0.4s · setup 4.6s · capture 8m 3.9s · encode (during capture) 8m 3.9s · assemble 0.7s';

describe('parsePhaseSummary', () => {
  it('reads every phase with minutes and seconds', () => {
    expect(parsePhaseSummary(SUMMARY)).toEqual([
      { phase: 'compile', seconds: 2.2 },
      { phase: 'extract', seconds: 82.5 },
      { phase: 'audio', seconds: 4.6 },
      { phase: 'probe', seconds: 0.4 },
      { phase: 'setup', seconds: 4.6 },
      { phase: 'capture', seconds: 483.9 },
      { phase: 'encode', seconds: 483.9 },
      { phase: 'assemble', seconds: 0.7 },
    ]);
  });

  it('skips phases it does not know', () => {
    expect(parsePhaseSummary('compile 1s · warp 3s')).toEqual([{ phase: 'compile', seconds: 1 }]);
  });

  it('returns nothing for an unrelated line', () => {
    expect(parsePhaseSummary('Capturing frame 9/150 (5 workers)')).toEqual([]);
  });
});

describe('parseProgressLine', () => {
  it('reads the percentage of a progress event', () => {
    expect(parseProgressLine('@hf-progress {"code":"capture","done":9,"total":150,"pct":28}')).toBe(
      28
    );
  });

  it('ignores human progress lines', () => {
    expect(parseProgressLine('Capturing frame 9/150')).toBeNull();
  });
});

describe('parseGpu', () => {
  it('detects software rendering', () => {
    expect(parseGpu(SUMMARY)).toBe('software');
  });

  it('detects a hardware gpu', () => {
    expect(parseGpu('GPU: browser GPU (auto-detect)')).toBeNull();
    expect(parseGpu('screenshot capture · hardware gpu · compile 1s')).toBe('hardware');
  });
});
