import { describe, expect, it } from 'vitest';

import { registerCanvasFormatGroups, registerCanvasFormats } from '@ggraphic/editor/host';
import {
  LEGACY_CANVAS_FORMAT_GROUPS,
  LEGACY_CANVAS_FORMATS,
} from '@ggraphic/editor/internal/formats/legacyCatalog';
import { canvasFormats } from '@ggraphic/editor/templates';
import { WIDE_FORMATS, wideFormatIdSchema } from '@gruenerator/contracts';

import { crossesFormatCategory, formatCategory, SERVER_FORMATS } from './pageConstants.js';

describe('SERVER_FORMATS', () => {
  it('knows the slide format as digital 1920 × 1080', () => {
    expect(SERVER_FORMATS['slide-16-9']).toMatchObject({
      category: 'digital',
      width: 1920,
      height: 1080,
      print: null,
    });
  });

  it('mirrors the canvas-editor format registry', () => {
    // What registerGrueneFormats adds to the editor's built-ins.
    registerCanvasFormatGroups(LEGACY_CANVAS_FORMAT_GROUPS);
    // `story-portrait` and `print-a5-hoch` are the Grünerator's own (grueneFormats.ts), not in the catalogue.
    registerCanvasFormats([
      ...LEGACY_CANVAS_FORMATS,
      {
        id: 'print-a5-hoch',
        label: 'Handzettel A5 hoch · 148 × 210 mm',
        description: '148 × 210 mm · 3 mm Beschnitt · einseitig',
        group: 'print',
        category: 'print',
        width: 1426,
        height: 2000,
        dpi: 300,
        iconKey: 'portrait',
        defaultExport: 'pdf',
        exportable: ['pdf', 'png'],
        print: {
          trimMm: { w: 148, h: 210 },
          bleedMm: 3,
          safeMm: 4,
          exportDpi: 300,
          pageCount: 1,
          imprint: 'every-page',
        },
      },
      {
        id: 'story-portrait',
        label: 'Story 9:16',
        description: '1080 × 1920 · 9:16',
        group: 'post',
        category: 'digital',
        width: 1080,
        height: 1920,
        dpi: 72,
        iconKey: 'portrait',
        defaultExport: 'png',
        exportable: ['png', 'jpeg'],
        print: null,
      },
      ...wideFormatIdSchema.options.map((id) => ({
        id,
        label: WIDE_FORMATS[id].label,
        description: WIDE_FORMATS[id].use,
        group: 'post',
        category: 'digital' as const,
        width: WIDE_FORMATS[id].width,
        height: WIDE_FORMATS[id].height,
        dpi: 72,
        iconKey: 'landscape' as const,
        defaultExport: 'png' as const,
        exportable: ['png', 'jpeg'] as const,
        print: null,
      })),
    ]);
    expect(SERVER_FORMATS).toEqual(
      Object.fromEntries(
        canvasFormats().map(({ id, category, width, height, dpi, print }) => [
          id,
          { id, category, width, height, dpi, print },
        ])
      )
    );
  });

  it('knows the print formats', () => {
    expect(
      Object.values(SERVER_FORMATS)
        .filter((f) => f.category === 'print')
        .map((f) => f.id)
    ).toEqual([
      'print-visitenkarte-quer',
      'print-visitenkarte-hoch',
      'print-a3-hoch',
      'print-a4-hoch',
      'print-a3-quer',
      'print-a1-hoch',
      'print-a1-quer',
      'print-grossflaeche',
      'print-citylight',
      'print-flyer-dinlang',
      'print-a6-hoch',
      'print-a6-quer',
      'print-briefbogen-a4',
      'print-zeitung-a4',
      'print-a5-hoch',
    ]);
  });
});

describe('formatCategory', () => {
  it.each([
    ['slide-16-9', 'digital'],
    ['post-portrait', 'digital'],
    ['print-a3-hoch', 'print'],
    // An unknown print id from a newer client is still print; legacy ids are digital.
    ['print-a5-quer', 'print'],
    ['story', 'digital'],
    [null, 'digital'],
  ] as const)('%s → %s', (id, category) => {
    expect(formatCategory(id)).toBe(category);
  });
});

describe('crossesFormatCategory', () => {
  it.each([
    ['post-portrait', 'print-a3-hoch', true],
    ['print-visitenkarte-quer', 'post-portrait', true],
    // A null stored format is the digital default.
    [null, 'print-a4-hoch', true],
    [null, 'post-portrait-tall', false],
    ['post-portrait', 'profile-square', false],
    ['print-visitenkarte-quer', 'print-visitenkarte-hoch', false],
  ] as const)('%s → %s: %s', (stored, next, crosses) => {
    expect(crossesFormatCategory(stored, next)).toBe(crosses);
  });
});
