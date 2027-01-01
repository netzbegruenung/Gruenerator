/**
 * The findings against the cases that made them necessary (21.12.2026): the
 * Bayern relaunch (a source that silently finds nothing), a Qdrant hiccup in
 * many Landesverbände at once, a known 404 every hour, and the hourly runs of
 * quiet Landesverbände that must stay silent.
 */
import { type ContentSyncRun, type ContentSyncSourceStat } from '@gruenerator/contracts';
import { describe, expect, it } from 'vitest';

import { computeContentSyncHealth, errorClass } from './contentSyncHealth.js';

const NOW = new Date('2026-12-21T16:30:00Z');
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

let seq = 0;
function stat(
  sourceId: string,
  partial: Partial<ContentSyncSourceStat> = {}
): ContentSyncSourceStat {
  return {
    sourceId,
    name: sourceId,
    stored: 0,
    updated: 0,
    skipped: 10,
    errors: 0,
    deadLinks: 0,
    errorSamples: [],
    ...partial,
  };
}

function run(
  agoMs: number,
  partial: Partial<ContentSyncRun> & { sources?: ContentSyncSourceStat[] } = {}
): ContentSyncRun {
  const sources = partial.sources ?? [];
  const sum = (k: 'stored' | 'updated' | 'skipped' | 'errors' | 'deadLinks') =>
    sources.reduce((n, s) => n + s[k], 0);
  return {
    id: `run-${seq++}`,
    sourceId: 'landesverbaende',
    landesverband: 'BY',
    name: 'Landesverband BY',
    status: 'success',
    recent: false,
    dryRun: false,
    stored: sum('stored'),
    updated: sum('updated'),
    skipped: sum('skipped'),
    errors: sum('errors'),
    deadLinks: sum('deadLinks'),
    failureMessage: null,
    errorSamples: sources.flatMap((s) => s.errorSamples),
    deadLinkSamples: [],
    runUrl: null,
    startedAt: new Date(NOW.getTime() - agoMs).toISOString(),
    durationMs: 1000,
    ...partial,
    sources,
  };
}

const kinds = (runs: ContentSyncRun[]) =>
  computeContentSyncHealth(runs, NOW).findings.map((f) => `${f.kind}:${f.title}`);

describe('computeContentSyncHealth', () => {
  it('flags a source that found nothing in a full run, even when the LV total looks fine', () => {
    const runs = [2, 1, 0].map((d) =>
      run(d * DAY + HOUR, {
        sources: [
          stat('bayern-fraktion', { skipped: 300 }),
          stat('bayern-lv-presse', { skipped: d === 2 ? 40 : 0 }),
        ],
      })
    );
    const health = computeContentSyncHealth(runs, NOW);
    expect(health.findings).toHaveLength(1);
    expect(health.findings[0]).toMatchObject({
      kind: 'empty',
      title: 'bayern-lv-presse',
      landesverband: 'BY',
      occurrences: 2,
      expected: 40,
      since: runs[1]!.startedAt,
      run: { sourceId: 'landesverbaende', landesverband: 'BY' },
    });
    expect(health.healthySources).toBe(1);
  });

  it('stays silent for hourly runs of a quiet Landesverband', () => {
    const runs = [
      run(14 * HOUR, {
        landesverband: 'NRW',
        name: 'Landesverband NRW',
        sources: [stat('nrw', { skipped: 1050 })],
      }),
      ...Array.from({ length: 13 }, (_, i) =>
        run((13 - i) * HOUR, {
          landesverband: 'NRW',
          name: 'Landesverband NRW',
          recent: true,
          sources: [stat('nrw', { skipped: 0 })],
        })
      ),
    ];
    expect(kinds(runs)).toEqual([]);
  });

  it('folds the same error starting in many sources in one hour into one finding', () => {
    const scroll = (lv: string) =>
      `https://gruene-${lv}.de/artikel/: Scroll operation failed: This operation was aborted`;
    const runs = ['BB', 'BE', 'HE', 'SN'].map((lv) =>
      run(5 * HOUR, {
        landesverband: lv,
        name: `Landesverband ${lv}`,
        recent: true,
        sources: [stat(`${lv}-lv`, { errors: 2, errorSamples: [scroll(lv)] })],
      })
    );
    const health = computeContentSyncHealth(runs, NOW);
    expect(health.findings).toHaveLength(1);
    expect(health.findings[0]).toMatchObject({
      kind: 'systemic',
      title: '<URL>: Scroll operation failed: This operation was aborted',
      affected: ['BB-lv (BB)', 'BE-lv (BE)', 'HE-lv (HE)', 'SN-lv (SN)'],
      run: null,
    });
  });

  it('drops an error once the next run of the source is clean', () => {
    const runs = [
      run(2 * HOUR, {
        recent: true,
        sources: [stat('by', { errors: 1, errorSamples: ['x: HTTP 500'] })],
      }),
      run(1 * HOUR, { recent: true, sources: [stat('by')] }),
    ];
    expect(kinds(runs)).toEqual([]);
  });

  it('reports a repeating 404 once, with how long it has lasted', () => {
    const pdf = 'PDF https://www.gruene-bayern.de/dateien/Regierungsprogramm.pdf: HTTP 404';
    const runs = [4, 3, 2, 1].map((h) =>
      run(h * HOUR, { recent: true, sources: [stat('by-pdf', { errors: 1, errorSamples: [pdf] })] })
    );
    const [only, ...rest] = computeContentSyncHealth(runs, NOW).findings;
    expect(rest).toEqual([]);
    expect(only).toMatchObject({ kind: 'errors', occurrences: 4, samples: [pdf], recent: true });
  });

  it('flags a source that stopped storing for much longer than its usual gap', () => {
    // Stored something every ~3 days, then nothing for 12.
    const runs = [30, 27, 24, 21, 18, 15, 12, 6, 1].map((d) =>
      run(d * DAY, { sources: [stat('by-presse', { stored: d >= 12 ? 1 : 0, skipped: 30 })] })
    );
    const health = computeContentSyncHealth(runs, NOW);
    expect(health.findings).toEqual([
      expect.objectContaining({ kind: 'stale', title: 'by-presse', expected: 3, occurrences: 2 }),
    ]);
  });

  it('reports an aborted target and one that stopped running', () => {
    const runs = [
      run(3 * HOUR, {
        sourceId: 'gruene-de',
        landesverband: null,
        name: 'Gruene DE',
        sources: [stat('gruene-de')],
      }),
      run(2 * HOUR, {
        sourceId: 'gruene-de',
        landesverband: null,
        name: 'gruene-de',
        status: 'failed',
        failureMessage: 'Timeout after 45 minutes',
      }),
      run(2 * DAY, {
        sourceId: 'gruenblog',
        landesverband: null,
        name: 'Gruenblog',
        sources: [stat('gruenblog')],
      }),
    ];
    expect(kinds(runs)).toEqual(['aborted:Gruene DE', 'missing:Gruenblog']);
  });

  it('reads runs from before per-source counts as one source, and forgets them after', () => {
    const legacy = run(2 * DAY, { errors: 3, errorSamples: ['x: HTTP 500'] });
    expect(kinds([legacy])).toEqual(['errors:Landesverband BY', 'missing:Landesverband BY']);
    const current = run(HOUR, { sources: [stat('bayern-lv-presse', { skipped: 5 })] });
    expect(kinds([legacy, current])).toEqual([]);
  });

  it('names the oldest run with per-source counts', () => {
    const legacy = run(3 * HOUR, { skipped: 4 });
    const current = run(HOUR, { sources: [stat('a')] });
    expect(computeContentSyncHealth([legacy, current], NOW).comparableSince).toBe(
      current.startedAt
    );
  });
});

describe('errorClass', () => {
  it('groups the same failure on different pages', () => {
    expect(errorClass('https://a.de/x/: Scroll operation failed')).toBe(
      errorClass('https://b.de/y: Scroll operation failed')
    );
    expect(errorClass('PDF https://a.de/f.pdf: HTTP 404')).toBe('PDF <URL>: HTTP 404');
  });
});
