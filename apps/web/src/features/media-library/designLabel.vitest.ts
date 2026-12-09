import { type CanvasContentItem } from '@gruenerator/contracts';
import { describe, expect, it } from 'vitest';

import { designLabel } from './designLabel';

const design = (format: string | null, pageCount: number | null = 1): CanvasContentItem => ({
  kind: 'canvas',
  id: 'c',
  title: 't',
  date: '2026-12-09T10:00:00.000Z',
  href: '/studio/canvas/c',
  deleteEndpoint: '/api/canvas/c',
  creatorName: null,
  accessType: 'owner',
  thumbnailUrl: null,
  format,
  pageCount,
});

describe('designLabel', () => {
  it('names a design after its format', () => {
    expect(designLabel(design('post-portrait'))).toBe('Sharepic');
    expect(designLabel(design('story-portrait'))).toBe('Story');
    expect(designLabel(design('newsletter-header'))).toBe('Newsletter-Header');
    expect(designLabel(design('slide-16-9', 8))).toBe('Präsentation · 8 Folien');
  });

  it('calls several sharepic pages a Karussell', () => {
    expect(designLabel(design('post-portrait', 5))).toBe('Karussell · 5 Seiten');
  });

  it('keeps old rows and unknown formats readable', () => {
    expect(designLabel(design(null, null))).toBe('Sharepic');
    expect(designLabel(design('print-a4'))).toBe('Design');
    expect(designLabel(design('format-von-morgen'))).toBe('Design');
  });
});
