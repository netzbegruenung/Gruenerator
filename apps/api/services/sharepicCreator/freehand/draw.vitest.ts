import sharp from 'sharp';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const aiText = vi.fn();
vi.mock('../../ai/generate.js', () => ({ aiText: (...a: unknown[]) => aiText(...a) }));
const renderHtmlDocument = vi.fn();
vi.mock('../../canvasRender/canvasRenderService.js', () => ({
  renderHtmlDocument: (...a: unknown[]) => renderHtmlDocument(...a),
}));
vi.mock('./photos.js', () => ({
  photoQueries: () => [],
  withoutQuery: () => [],
  findPhoto: vi.fn(),
  loadStockPhoto: vi.fn(),
}));
vi.mock('./page.js', () => ({
  PALETTE: { 'de-DE': { tanne: '#005538' } },
  buildDocument: async (slide: { html: string }) => slide.html,
  addLogo: async (image: Buffer) => ({ image, calm: true }),
}));
vi.mock('./measure.js', () => ({ measureSlide: async () => [], hiddenTexts: async () => [] }));

const { drawFreehand } = await import('./draw.js');

const slides = (...texts: string[]) =>
  texts.map((t) => `\`\`\`html\n<p>${t}</p>\n\`\`\``).join('\n');
const png = await sharp({ create: { width: 8, height: 8, channels: 3, background: '#005538' } })
  .png()
  .toBuffer();
const url = `data:image/png;base64,${png.toString('base64')}`;
const textOf = (html: string) => /<p>(.*)<\/p>/.exec(html)![1];
const finding = (text: string) => JSON.stringify({ befunde: [{ slide: 1, schwer: true, text }] });

const order = (texte: string[][]) => ({
  auftrag: 'Karte',
  vorgaben: { texte },
  locale: 'de-DE' as const,
  groesse: '4:5' as const,
});

/** Answers of the vision check, in order; an Error makes it fail. */
function answers(drawing: string, checks: (string | Error)[]) {
  aiText.mockImplementation(async ({ lane }: { lane: string }) => {
    if (lane === 'sharepic_creator') return drawing;
    const next = checks.shift()!;
    if (next instanceof Error) throw next;
    return next;
  });
}

describe('drawFreehand', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    renderHtmlDocument.mockImplementation(async ({ html }: { html: string }) => ({
      image: url,
      bare: url,
      texts: [{ text: textOf(html) }],
    }));
  });

  it('renders one slide at a time', async () => {
    let running = 0;
    let most = 0;
    renderHtmlDocument.mockImplementation(async ({ html }: { html: string }) => {
      most = Math.max(most, ++running);
      await new Promise((resolve) => setTimeout(resolve, 5));
      running--;
      return { image: url, bare: url, texts: [{ text: textOf(html) }] };
    });
    answers(slides('A', 'B', 'C'), ['{"befunde":[]}']);
    const { images } = await drawFreehand(order([['A'], ['B'], ['C']]));
    expect(images).toHaveLength(3);
    expect(most).toBe(1);
  });

  it('looks at the repaired pictures again and tells what is still wrong', async () => {
    answers(slides('A'), [finding('Person im Foto'), finding('Person immer noch im Foto')]);
    expect((await drawFreehand(order([['A']]))).offen).toEqual([
      'Slide 1: Person immer noch im Foto',
    ]);
    answers(slides('A'), [finding('Person im Foto'), '{"befunde":[]}']);
    expect((await drawFreehand(order([['A']]))).offen).toEqual([]);
  });

  it('keeps a severe finding as unverified when the second look fails', async () => {
    answers(slides('A'), [finding('Person im Foto'), new Error('timeout')]);
    const { offen } = await drawFreehand(order([['A']]));
    expect(offen).toHaveLength(1);
    expect(offen[0]).toContain('Person im Foto (nach der Überarbeitung nicht noch einmal geprüft)');
  });
});
