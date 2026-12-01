import { describe, expect, it } from 'vitest';

import {
  COLLAB_SUBTYPES,
  DOCS_LIST_WITH_PDF_SUBTYPES,
  DOCS_ONLY_SUBTYPES,
  OFFICE_SUBTYPES,
} from './constants.js';

describe('video subtype', () => {
  it('is a collaborative subtype but stays out of docs and office listings', () => {
    expect(COLLAB_SUBTYPES).toContain('video');
    expect(DOCS_ONLY_SUBTYPES).not.toContain('video');
    expect(OFFICE_SUBTYPES).not.toContain('video');
  });
});

describe('pdf subtype', () => {
  it('is a collaborative subtype, an office subtype, and not docs-only', () => {
    expect(COLLAB_SUBTYPES).toContain('pdf');
    expect(OFFICE_SUBTYPES).toContain('pdf');
    expect(DOCS_ONLY_SUBTYPES).not.toContain('pdf');
  });
});

describe('DOCS_LIST_WITH_PDF_SUBTYPES', () => {
  it('is the docs-only list plus pdf, and leaves DOCS_ONLY_SUBTYPES alone', () => {
    expect(DOCS_LIST_WITH_PDF_SUBTYPES).toEqual([...DOCS_ONLY_SUBTYPES, 'pdf']);
    expect(DOCS_ONLY_SUBTYPES).not.toContain('pdf');
  });
});
