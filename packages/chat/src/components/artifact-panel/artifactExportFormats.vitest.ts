import { describe, expect, it } from 'vitest';

import { exportFormatsFor } from './artifactActions';

import type { ThreadArtifactRef } from '../../stores/artifactLiveStore';

const doc = (subtype: string) =>
  ({
    kind: 'artifact',
    artifact: { type: 'document', subtype, id: 'd1', title: 'Termine' },
  }) as unknown as ThreadArtifactRef;

describe('exportFormatsFor', () => {
  it('offers the editor formats a docked document can export', () => {
    expect(exportFormatsFor(doc('blocknote'))).toEqual(['docx', 'pdf', 'odt', 'md', 'txt']);
  });

  it('offers xlsx, ods and csv for a docked sheet', () => {
    expect(exportFormatsFor(doc('sheets'))).toEqual(['xlsx', 'ods', 'csv']);
  });
});
