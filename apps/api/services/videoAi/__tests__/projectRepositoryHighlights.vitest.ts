import { readFileSync } from 'node:fs';

import { describe, expect, it, vi } from 'vitest';

vi.mock('../../../database/services/PostgresService.js', () => ({ getPostgresInstance: vi.fn() }));
vi.mock('../../sharedMediaService.js', () => ({ getSharedMediaService: vi.fn() }));

import { toProjectDto, type ProjectRow } from '../projectRepository.js';

const HIGHLIGHT = {
  id: 'h1',
  fromUnit: 'c1.s1',
  toUnit: 'c1.s4',
  start: 5,
  end: 50,
  titel: 'Titel',
  grund: 'Grund',
  score: 0.7,
  source: 'ohne-ki',
  childProjectId: null,
};

function row(extra: Record<string, unknown>): ProjectRow {
  return {
    id: '3f1c2a9e-8f5b-4a3e-9d2a-1b2c3d4e5f60',
    slug_suffix: 'abc123',
    title: 'T',
    status: 'ready',
    error: null,
    brief: { title: 'T', format: '9:16', style: 'talking-head-ruhig' },
    inputs: [],
    warnings: [],
    analysis: null,
    versions: [],
    current_version: null,
    handed_off_at: null,
    created_at: new Date('2026-12-09T10:00:00Z'),
    ...extra,
  } as unknown as ProjectRow;
}

describe('toProjectDto highlights', () => {
  it('maps highlights and parentProjectId', () => {
    const dto = toProjectDto(
      row({ highlights: [HIGHLIGHT], parent_project_id: '4f1c2a9e-8f5b-4a3e-9d2a-1b2c3d4e5f60' })
    );
    // No analysis on the row, so no face to frame: focusX is null.
    expect(dto.highlights).toEqual([{ ...HIGHLIGHT, dismissed: false, focusX: null }]);
    expect(dto.parentProjectId).toBe('4f1c2a9e-8f5b-4a3e-9d2a-1b2c3d4e5f60');
  });

  it('gives null for ordinary projects', () => {
    const dto = toProjectDto(row({ highlights: null, parent_project_id: null }));
    expect(dto.highlights).toBeNull();
    expect(dto.parentProjectId).toBeNull();
  });
});

describe('toProjectDto malformed highlights', () => {
  it('sends null instead of an unparsed list', () => {
    expect(toProjectDto(row({ highlights: [{ id: 'h1', titel: 5 }] })).highlights).toBeNull();
    expect(toProjectDto(row({ highlights: 'kaputt' })).highlights).toBeNull();
  });
});

describe('markHandedOff', () => {
  it('refuses a highlights parent in SQL, and says why on the other 409 paths', async () => {
    const { getPostgresInstance } = await import('../../../database/services/PostgresService.js');
    const query = vi.fn(async () => []);
    vi.mocked(getPostgresInstance).mockReturnValue({ query } as never);
    const { markHandedOff, isHighlightsParent } = await import('../projectRepository.js');
    expect(await markHandedOff('id', 'user')).toBeNull();
    const sql = (query.mock.calls[0] as unknown as [string])[0];
    expect(sql).toContain('jsonb_array_length(versions) > 0');
    expect(sql).toContain("brief ->> 'mode'");

    const parent = row({ brief: { mode: 'highlights' }, versions: [] });
    expect(isHighlightsParent(parent)).toBe(true);
    expect(isHighlightsParent(row({ versions: [] }))).toBe(false);
  });
});

describe('highlights migration', () => {
  const sql = readFileSync(
    new URL(
      '../../../database/postgres/migrations/zz_20261209b_video_ai_highlights.sql',
      import.meta.url
    ),
    'utf8'
  );

  it('has no transaction control and keeps children on parent removal', () => {
    expect(sql).not.toMatch(/\b(BEGIN|COMMIT)\b/i);
    expect(sql).toMatch(
      /parent_project_id uuid NULL REFERENCES video_ai_projects\(id\) ON DELETE SET NULL/
    );
    expect(sql).toMatch(/highlights jsonb NULL/);
    expect(sql).toMatch(/WHERE deleted_at IS NULL/);
  });
});
