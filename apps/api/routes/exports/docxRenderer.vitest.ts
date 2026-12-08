/**
 * Alt text of pictures in the DOCX export (#6326). Reads the produced
 * `word/document.xml`: a picture without alt text must not carry an invented
 * description, it is marked decorative instead.
 */

import AdmZip from 'adm-zip';
import * as docx from 'docx';
import { describe, expect, it } from 'vitest';

import { renderBlocks } from './docxRenderer.js';

import type { ResolvedImage } from './imageResolver.js';
import type { FormattedBlock } from './types.js';

// 1x1 PNG
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC',
  'base64'
);
const IMAGE: ResolvedImage = { type: 'png', data: PNG, width: 10, height: 10 };

async function documentXml(blocks: FormattedBlock[]): Promise<string> {
  const children = renderBlocks(docx, blocks, { images: new Map([['a.png', IMAGE]]) });
  const buffer = await docx.Packer.toBuffer(new docx.Document({ sections: [{ children }] }));
  return new AdmZip(buffer).readAsText('word/document.xml');
}

function docPr(xml: string): string {
  const match = /<wp:docPr\b[^>]*?(?:\/>|>[\s\S]*?<\/wp:docPr>)/.exec(xml);
  if (!match) throw new Error('no wp:docPr in document.xml');
  return match[0];
}

describe('docx export picture alt text', () => {
  it('does not invent "Bild" as the description and marks the picture decorative', async () => {
    const pr = docPr(await documentXml([{ kind: 'image', src: 'a.png', alt: '' }]));
    expect(pr).not.toContain('Bild');
    expect(pr).not.toMatch(/\bdescr="/);
    expect(pr).not.toMatch(/\btitle="/);
    expect(pr).toContain('adec:decorative');
  });

  it('keeps real alt text as description and is not decorative', async () => {
    const pr = docPr(await documentXml([{ kind: 'image', src: 'a.png', alt: 'Wahlplakat' }]));
    expect(pr).toContain('descr="Wahlplakat"');
    expect(pr).not.toContain('adec:decorative');
  });
});
