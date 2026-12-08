/**
 * Slide titles are real title placeholders and the title-slide logo has alt
 * text (#6269). Reads the produced slide XML.
 */
import { type Slide } from '@gruenerator/contracts';
import AdmZip from 'adm-zip';
import { describe, expect, it } from 'vitest';

import { exportPresentationToPptx } from './presentationPptxExport.js';

function slide(partial: Partial<Slide>): Slide {
  return {
    id: 'x',
    layout: 'content',
    title: '',
    body: '',
    notes: '',
    background: null,
    transition: null,
    fragments: false,
    autoAnimate: false,
    hidden: false,
    codeLanguage: null,
    variant: null,
    ...partial,
  };
}

function xmlOf(buf: Buffer, n: number): string {
  return new AdmZip(buf).readAsText(`ppt/slides/slide${n}.xml`);
}

/** The `<p:sp>` that carries a given placeholder type. */
function placeholderShape(xml: string, type: string): string | null {
  return (
    [...xml.matchAll(/<p:sp>[\s\S]*?<\/p:sp>/g)]
      .map((m) => m[0])
      .find((sp) => new RegExp(`<p:ph[^>]*\\btype="${type}"`).test(sp)) ?? null
  );
}

const LAYOUTS = ['title', 'quote', 'code', 'image', 'split', 'content'] as const;

describe('pptx export accessibility', () => {
  it.each(LAYOUTS)('%s slide: the title is a title placeholder', async (layout) => {
    const buf = await exportPresentationToPptx(
      [slide({ layout, title: 'Klimaschutz jetzt', body: 'Text' })],
      'Deck'
    );
    const title = placeholderShape(xmlOf(buf, 1), 'title');
    expect(title).not.toBeNull();
    expect(title).toContain('Klimaschutz jetzt');
  });

  it('title placeholders keep the slide geometry the plain box had', async () => {
    const buf = await exportPresentationToPptx(
      [slide({ layout: 'content', title: 'Titel', body: '- a' })],
      'Deck'
    );
    const title = placeholderShape(xmlOf(buf, 1), 'title') ?? '';
    // MARGIN = 72px = 0.75in = 685800 EMU, top padding 64px = 609600 EMU
    expect(title).toContain('<a:off x="685800" y="609600"/>');
  });

  it('a slide without a title has no title placeholder', async () => {
    const buf = await exportPresentationToPptx(
      [slide({ layout: 'content', title: '', body: '- a' })],
      'Deck'
    );
    expect(xmlOf(buf, 1)).not.toMatch(/<p:ph[^>]*type="title"/);
  });

  it('the title-slide logo has alt text', async () => {
    const buf = await exportPresentationToPptx(
      [slide({ layout: 'title', title: 'Deck', body: 'Untertitel' })],
      'Deck',
      null,
      { brand: 'de-DE', showLogo: true }
    );
    const pics = [...xmlOf(buf, 1).matchAll(/<p:pic>[\s\S]*?<\/p:pic>/g)].map((m) => m[0]);
    expect(pics).toHaveLength(1);
    // pptxgenjs falls back to the file name ("preencoded.png") without altText
    expect(pics[0]).toMatch(/<p:cNvPr[^>]*\bdescr="Sonnenblume"/);
  });
});
