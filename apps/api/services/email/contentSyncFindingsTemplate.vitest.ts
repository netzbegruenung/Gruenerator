/**
 * The findings mail says what the admin panel says, escapes what upstream
 * sites put into error messages, and links to the panel.
 */
import { type ContentSyncFinding } from '@gruenerator/contracts';
import { describe, expect, it } from 'vitest';

import { renderContentSyncFindingsTemplate } from './templates.js';

const EMPTY: ContentSyncFinding = {
  key: 'empty:landesverbaende:BY/bayern-lv-presse',
  kind: 'empty',
  title: 'Bayern Presse',
  landesverband: 'BY',
  since: '2026-12-20T02:17:00.000Z',
  occurrences: 2,
  samples: [],
  affected: [],
  expected: 40,
  recent: null,
  runUrl: null,
  run: { sourceId: 'landesverbaende', landesverband: 'BY' },
};

const SYSTEMIC: ContentSyncFinding = {
  ...EMPTY,
  key: 'systemic:<URL>: boom',
  kind: 'systemic',
  title: '<URL>: boom',
  landesverband: null,
  samples: ['https://a.de/<script>: boom'],
  affected: ['Berlin (BE)', 'Hessen (HE)', 'Sachsen (SN)'],
  expected: null,
  run: null,
};

describe('renderContentSyncFindingsTemplate', () => {
  it('describes each finding and links to the panel', () => {
    const { html, text } = renderContentSyncFindingsTemplate({ findings: [EMPTY, SYSTEMIC] });
    expect(text).toContain(
      'Bayern Presse (BY): Hat im Vollauf nichts gefunden (sonst 40 Dokumente)'
    );
    expect(text).toContain('Berlin (BE), Hessen (HE), Sachsen (SN)');
    expect(text).toContain('/admin/content-sync');
    expect(html).toContain('/admin/content-sync');
  });

  it('escapes error text from upstream sites', () => {
    const { html } = renderContentSyncFindingsTemplate({ findings: [SYSTEMIC] });
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
  });
});
