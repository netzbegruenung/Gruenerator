import { beforeEach, describe, expect, it, vi } from 'vitest';

const query = vi.hoisted(() => vi.fn());
vi.mock('../../database/services/PostgresService.js', () => ({
  getPostgresInstance: () => ({ query }),
}));

import { loadProjectCaptions, parseCaptionSegments } from './projectCaptions.js';

beforeEach(() => {
  query.mockReset();
});

describe('parseCaptionSegments', () => {
  it('keeps timed segments with text and drops blank or malformed ones', () => {
    const stored = JSON.stringify([
      { startTime: 0, endTime: 1, text: 'Hallo', extra: 1 },
      { startTime: 1, endTime: 2, text: '  ' },
      { startTime: 'x', endTime: 2, text: 'kaputt' },
    ]);
    expect(parseCaptionSegments(stored)).toEqual([{ startTime: 0, endTime: 1, text: 'Hallo' }]);
  });

  it('returns null for legacy text, bad JSON and nothing usable', () => {
    expect(parseCaptionSegments('00:00.0 - 00:01.0\nHallo')).toBeNull();
    expect(parseCaptionSegments('[oops')).toBeNull();
    expect(parseCaptionSegments('[]')).toBeNull();
    expect(parseCaptionSegments(null)).toBeNull();
  });
});

describe('loadProjectCaptions', () => {
  it('reads the project the share was made from', async () => {
    query.mockResolvedValue([{ subtitles: '[{"startTime":0,"endTime":1,"text":"Hi"}]' }]);
    expect(await loadProjectCaptions('p1')).toEqual([{ startTime: 0, endTime: 1, text: 'Hi' }]);
    expect(query).toHaveBeenCalledWith(expect.stringContaining('subtitler_projects'), ['p1']);
  });

  it('asks nothing for a share without a project', async () => {
    expect(await loadProjectCaptions(null)).toBeNull();
    expect(query).not.toHaveBeenCalled();
  });

  it('degrades to null when the read fails', async () => {
    query.mockImplementation(async () => {
      throw new Error('db down');
    });
    expect(await loadProjectCaptions('p1')).toBeNull();
  });
});
