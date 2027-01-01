/**
 * Tests for Mistral OCR 4 integration
 *
 * Verifies:
 * - Correct document type selection (image vs document URL)
 * - SDK-typed request construction (camelCase)
 * - Response parsing with OCR 4 typed fields (usageInfo.pagesProcessed)
 * - Error handling
 *
 * Run with: pnpm --filter @gruenerator/api test
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockProcess = vi.fn();

vi.mock('../ai/mistralClient.js', () => ({
  default: {
    ocr: { process: mockProcess },
  },
}));

vi.mock('fs', () => ({
  promises: {
    readFile: vi.fn().mockResolvedValue(Buffer.from('fake-file-content')),
  },
}));

import { NoTextExtractedError } from './errors.js';
import {
  extractBase64WithMistralOCR,
  extractPagesWithMistralOCR,
  extractTextWithMistralOCR,
} from './mistralIntegration.js';

const getMediaType = (ext: string) => {
  const map: Record<string, string> = {
    '.pdf': 'application/pdf',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  };
  return map[ext] || 'application/octet-stream';
};

const makeOcrResponse = (overrides: Record<string, unknown> = {}) => ({
  pages: [
    { markdown: '# Page 1\nSome content', index: 0, images: [], dimensions: null },
    { markdown: '## Page 2\nMore content', index: 1, images: [], dimensions: null },
  ],
  model: 'mistral-ocr-4-0',
  usageInfo: { pagesProcessed: 2, docSizeBytes: 1024 },
  ...overrides,
});

beforeEach(() => {
  mockProcess.mockReset();
});

describe('extractTextWithMistralOCR', () => {
  it('sends document_url for PDF files', async () => {
    mockProcess.mockResolvedValue(makeOcrResponse());

    await extractTextWithMistralOCR('/tmp/test.pdf', getMediaType);

    expect(mockProcess).toHaveBeenCalledOnce();
    const req = mockProcess.mock.calls[0][0];
    expect(req.model).toBe('mistral-ocr-latest');
    expect(req.document.type).toBe('document_url');
    expect(req.document.documentUrl).toMatch(/^data:application\/pdf;base64,/);
    expect(req.includeImageBase64).toBe(false);
  });

  /**
   * Wächter gegen einen stillen Datenverlust, nicht gegen einen Tippfehler.
   *
   * Mit `tableFormat` legt Mistral die Tabelle in `page.tables[]` und lässt im
   * Markdown nur einen Verweis (`[tbl-0.html](tbl-0.html)`) zurück — und
   * `page.markdown` ist alles, was unten gelesen wird. Gemessen am 24.08.2026
   * an einer Seite mit der Löschfristen-Tabelle: mit der Option 202 Zeichen
   * ohne eine einzige Zelle, ohne sie 632 Zeichen samt vollständiger Tabelle.
   *
   * Die Option kam am 01.03.2026 in bester Absicht herein („for OCR 3's
   * improved table extraction") und fiel niemandem auf: die Zeichenzahl sinkt
   * bloss, das Dokument sieht weiterhin extrahiert aus. Wer sie wiederhaben
   * will, liest zuerst `page.tables` ein.
   */
  it('fordert kein tableFormat an — sonst fehlt die Tabelle im Markdown', async () => {
    mockProcess.mockResolvedValue(makeOcrResponse());

    await extractTextWithMistralOCR('/tmp/test.pdf', getMediaType);

    expect(mockProcess.mock.calls[0][0]).not.toHaveProperty('tableFormat');
  });

  /** Ohne `imageLimit: 0` antwortet die API auf DOCX/PPTX mit 400 (gemessen 10.12.2026). */
  it('sends imageLimit 0 for DOCX, and leaves it off for PDFs and images', async () => {
    mockProcess.mockResolvedValue(makeOcrResponse());

    await extractTextWithMistralOCR('/tmp/antrag.docx', getMediaType);
    await extractTextWithMistralOCR('/tmp/test.pdf', getMediaType);
    await extractTextWithMistralOCR('/tmp/photo.png', getMediaType);
    await extractBase64WithMistralOCR(
      'ZmFrZQ==',
      'folien.pptx',
      'application/vnd.openxmlformats-officedocument.presentationml.presentation'
    );

    const [docx, pdf, png, pptx] = mockProcess.mock.calls.map((c) => c[0]);
    expect(docx.imageLimit).toBe(0);
    expect(pptx.imageLimit).toBe(0);
    expect(pdf).not.toHaveProperty('imageLimit');
    expect(png).not.toHaveProperty('imageLimit');
  });

  it('sends image_url for image files', async () => {
    mockProcess.mockResolvedValue(makeOcrResponse());

    await extractTextWithMistralOCR('/tmp/photo.png', getMediaType);

    const req = mockProcess.mock.calls[0][0];
    expect(req.document.type).toBe('image_url');
    expect(req.document.imageUrl).toMatch(/^data:image\/png;base64,/);
  });

  it('sends image_url for all supported image extensions', async () => {
    const imageExts = [
      '.png',
      '.jpg',
      '.jpeg',
      '.gif',
      '.webp',
      '.avif',
      '.tiff',
      '.bmp',
      '.heic',
      '.heif',
    ];

    for (const ext of imageExts) {
      mockProcess.mockResolvedValue(makeOcrResponse());
      await extractTextWithMistralOCR(`/tmp/file${ext}`, getMediaType);

      const req = mockProcess.mock.calls.at(-1)![0];
      expect(req.document.type).toBe('image_url');
    }
  });

  it('sends document_url for non-image files', async () => {
    mockProcess.mockResolvedValue(makeOcrResponse());

    await extractTextWithMistralOCR('/tmp/report.docx', getMediaType);

    const req = mockProcess.mock.calls[0][0];
    expect(req.document.type).toBe('document_url');
    expect(req.document.documentUrl).toMatch(/^data:application\/vnd/);
  });

  it('joins multiple pages with separator', async () => {
    mockProcess.mockResolvedValue(makeOcrResponse());

    const result = await extractTextWithMistralOCR('/tmp/test.pdf', getMediaType);

    expect(result.text).toContain('# Page 1');
    expect(result.text).toContain('---');
    expect(result.text).toContain('## Page 2');
  });

  it('returns correct ExtractionResult shape', async () => {
    mockProcess.mockResolvedValue(makeOcrResponse());

    const result = await extractTextWithMistralOCR('/tmp/test.pdf', getMediaType);

    expect(result.method).toBe('mistral-ocr');
    expect(result.pageCount).toBe(2);
    expect(result.confidence).toBeUndefined();
    expect(result.stats?.pages).toBe(2);
    expect(result.stats?.successfulPages).toBe(2);
    expect(result.stats?.method).toBe('mistral-ocr-4-0');
  });

  it('asks for page confidence and keeps headers/footers in the text by default', async () => {
    mockProcess.mockResolvedValue(makeOcrResponse());

    await extractTextWithMistralOCR('/tmp/test.pdf', getMediaType);

    const req = mockProcess.mock.calls[0][0];
    expect(req.confidenceScoresGranularity).toBe('page');
    expect(req.extractHeader).toBe(false);
    expect(req.extractFooter).toBe(false);
  });

  it('passes extractHeader/extractFooter through when set', async () => {
    mockProcess.mockResolvedValue(makeOcrResponse());

    await extractTextWithMistralOCR('/tmp/test.pdf', getMediaType, {
      extractHeader: true,
      extractFooter: true,
    });

    const req = mockProcess.mock.calls[0][0];
    expect(req.extractHeader).toBe(true);
    expect(req.extractFooter).toBe(true);
  });

  it('reports the mean page confidence from the API', async () => {
    const score = (avg: number) => ({
      averagePageConfidenceScore: avg,
      minimumPageConfidenceScore: 0.1,
    });
    mockProcess.mockResolvedValue(
      makeOcrResponse({
        pages: [
          { markdown: 'a', index: 0, images: [], dimensions: null, confidenceScores: score(0.9) },
          { markdown: 'b', index: 1, images: [], dimensions: null, confidenceScores: score(0.7) },
        ],
      })
    );

    const result = await extractTextWithMistralOCR('/tmp/test.pdf', getMediaType);

    expect(result.confidence).toBeCloseTo(0.8);
  });

  it('filters out empty pages', async () => {
    mockProcess.mockResolvedValue(
      makeOcrResponse({
        pages: [
          { markdown: '# Content', index: 0, images: [], dimensions: null },
          { markdown: '   ', index: 1, images: [], dimensions: null },
          { markdown: 'More text', index: 2, images: [], dimensions: null },
        ],
        usageInfo: { pagesProcessed: 3, docSizeBytes: 512 },
      })
    );

    const result = await extractTextWithMistralOCR('/tmp/test.pdf', getMediaType);

    expect(result.text).not.toContain('   ');
    expect(result.text).toContain('# Content');
    expect(result.text).toContain('More text');
    expect(result.pageCount).toBe(3);
  });

  it('throws when no pages returned', async () => {
    mockProcess.mockResolvedValue({
      pages: [],
      model: 'mistral-ocr-4-0',
      usageInfo: { pagesProcessed: 0, docSizeBytes: 0 },
    });

    await expect(extractTextWithMistralOCR('/tmp/test.pdf', getMediaType)).rejects.toThrow(
      'No pages returned from Mistral OCR'
    );
  });

  it('throws when all pages are empty', async () => {
    mockProcess.mockResolvedValue(
      makeOcrResponse({
        pages: [
          { markdown: '', index: 0, images: [], dimensions: null },
          { markdown: '  \n  ', index: 1, images: [], dimensions: null },
        ],
      })
    );

    await expect(extractTextWithMistralOCR('/tmp/test.pdf', getMediaType)).rejects.toBeInstanceOf(
      NoTextExtractedError
    );
  });

  it('wraps API errors with context', async () => {
    mockProcess.mockRejectedValue(new Error('API rate limit exceeded'));

    await expect(extractTextWithMistralOCR('/tmp/test.pdf', getMediaType)).rejects.toThrow(
      'Mistral OCR extraction failed: API rate limit exceeded'
    );
  });
});

/**
 * Der Einstieg, an dem der Fehler aus #2818 tatsächlich hing: Chat-Anhänge
 * kommen als base64 und nehmen nie den Weg über die Platte. Die Datei hatte für
 * diese Funktion bis dahin keine einzige Zusicherung — der Wächter gegen
 * `tableFormat` wäre also ausgerechnet für den gemeldeten Pfad blind gewesen.
 */
describe('extractBase64WithMistralOCR', () => {
  const base64 = Buffer.from('fake-file-content').toString('base64');

  it('fordert kein tableFormat an — sonst fehlt die Tabelle im Markdown', async () => {
    mockProcess.mockResolvedValue(makeOcrResponse());

    await extractBase64WithMistralOCR(base64, 'datenschutz.pdf', 'application/pdf');

    expect(mockProcess.mock.calls[0][0]).not.toHaveProperty('tableFormat');
  });

  it('sends document_url for PDF attachments', async () => {
    mockProcess.mockResolvedValue(makeOcrResponse());

    await extractBase64WithMistralOCR(base64, 'datenschutz.pdf', 'application/pdf');

    const req = mockProcess.mock.calls[0][0];
    expect(req.model).toBe('mistral-ocr-latest');
    expect(req.document.type).toBe('document_url');
    expect(req.document.documentUrl).toBe(`data:application/pdf;base64,${base64}`);
    expect(req.includeImageBase64).toBe(false);
  });

  it('sends image_url for image attachments', async () => {
    mockProcess.mockResolvedValue(makeOcrResponse());

    await extractBase64WithMistralOCR(base64, 'foto.png', 'image/png');

    const req = mockProcess.mock.calls[0][0];
    expect(req.document.type).toBe('image_url');
    expect(req.document.imageUrl).toMatch(/^data:image\/png;base64,/);
  });

  it('returns the joined pages as ExtractionResult', async () => {
    mockProcess.mockResolvedValue(makeOcrResponse());

    const result = await extractBase64WithMistralOCR(base64, 'datenschutz.pdf', 'application/pdf');

    expect(result.text).toContain('# Page 1');
    expect(result.text).toContain('## Page 2');
    expect(result.method).toBe('mistral-ocr');
    expect(result.pageCount).toBe(2);
  });

  it('wraps API errors with context', async () => {
    mockProcess.mockRejectedValue(new Error('API rate limit exceeded'));

    await expect(
      extractBase64WithMistralOCR(base64, 'datenschutz.pdf', 'application/pdf')
    ).rejects.toThrow('Mistral OCR extraction failed: API rate limit exceeded');
  });
});

describe('extractPagesWithMistralOCR', () => {
  it('gibt für die erfundene Zählung einer leeren Seite leeren Text zurück, echte Zahlen bleiben', async () => {
    const invented = Array.from({ length: 1000 }, (_, i) => `${i + 1}.`).join('   ');
    const shortList = Array.from({ length: 12 }, (_, i) => `${i + 1}.`).join('\n');
    mockProcess.mockResolvedValue({
      pages: [
        { index: 7, markdown: '# Anlage 8' },
        { index: 8, markdown: '2024 1.200 3.400\n\n2025 1.900 3.800' },
        { index: 9, markdown: `\n ${invented}` },
        { index: 10, markdown: shortList },
      ],
    });
    const byPage = await extractPagesWithMistralOCR('YjY0', 'application/pdf', [8, 9, 10, 11]);
    expect([...byPage]).toEqual([
      [8, '# Anlage 8'],
      [9, '2024 1.200 3.400\n\n2025 1.900 3.800'],
      [10, ''],
      [11, shortList],
    ]);
  });
});
