import { articleDocSchema, type ArticleDoc } from '@gruenerator/contracts';
import { describe, expect, it } from 'vitest';

import {
  docKey,
  edited,
  lockedParagraphs,
  newImageBlock,
  newTextBlock,
  toArticleDoc,
  toEditorBlocks,
  toggleHeading,
  toggleList,
} from './articleBlocks';

const doc: ArticleDoc = {
  type: 'doc',
  content: [
    { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Worum es geht' }] },
    {
      type: 'paragraph',
      content: [
        { type: 'text', text: 'Zeile eins' },
        { type: 'hardBreak' },
        { type: 'text', text: 'Zeile zwei' },
      ],
    },
    {
      type: 'paragraph',
      content: [
        { type: 'text', text: 'Mit ' },
        { type: 'text', text: 'fett', marks: [{ type: 'bold' }] },
      ],
    },
    {
      type: 'bulletList',
      content: [
        {
          type: 'listItem',
          content: [{ type: 'paragraph', content: [{ type: 'text', text: 'A' }] }],
        },
        {
          type: 'listItem',
          content: [{ type: 'paragraph', content: [{ type: 'text', text: 'B' }] }],
        },
      ],
    },
    {
      type: 'blockquote',
      content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Zitat' }] }],
    },
    { type: 'image', attrs: { src: '/api/share/abcdef/preview', alt: 'Rad' } },
  ],
};

describe('toEditorBlocks', () => {
  it('makes plain blocks editable and keeps marked text locked', () => {
    const blocks = toEditorBlocks(doc);
    expect(blocks.map((b) => (b.kind === 'text' ? `text:${b.style}` : b.kind))).toEqual([
      'text:heading2',
      'text:paragraph',
      'locked',
      'list',
      'text:quote',
      'image',
    ]);
    expect(blocks[1]).toMatchObject({ text: 'Zeile eins\nZeile zwei' });
    expect(blocks[3]).toMatchObject({ text: 'A\nB', ordered: false });
  });

  it('gives an empty text one empty paragraph to write into', () => {
    expect(toEditorBlocks({ type: 'doc' })).toMatchObject([{ kind: 'text', text: '' }]);
  });
});

describe('toArticleDoc', () => {
  it('writes an untouched document back exactly as it was read', () => {
    expect(JSON.stringify(toArticleDoc(toEditorBlocks(doc)))).toBe(JSON.stringify(doc));
  });

  it('rebuilds edited blocks as valid article nodes', () => {
    const blocks = toEditorBlocks(doc);
    const para = blocks[1];
    const list = blocks[3];
    if (para?.kind !== 'text' || list?.kind !== 'list') throw new Error('shape');
    blocks[1] = edited(para, { text: 'Neu\nzweite Zeile' });
    blocks[3] = edited(list, { text: 'A\n\nC ' });
    blocks.push(newTextBlock('heading3', 'Ende'), newImageBlock('/api/share/xyz123/preview'));
    const out = toArticleDoc(blocks);
    expect(articleDocSchema.safeParse(out).success).toBe(true);
    expect(out.content?.[1]).toEqual({
      type: 'paragraph',
      content: [
        { type: 'text', text: 'Neu' },
        { type: 'hardBreak' },
        { type: 'text', text: 'zweite Zeile' },
      ],
    });
    expect(out.content?.[3]?.content).toHaveLength(2);
    expect(out.content?.[6]).toEqual({
      type: 'heading',
      attrs: { level: 3 },
      content: [{ type: 'text', text: 'Ende' }],
    });
    expect(out.content?.[0]).toBe(doc.content?.[0]);
  });

  it('writes an empty paragraph without content', () => {
    expect(toArticleDoc([newTextBlock()])).toEqual({
      type: 'doc',
      content: [{ type: 'paragraph' }],
    });
  });
});

describe('toggles', () => {
  it('turns a paragraph into a heading and back', () => {
    const p = newTextBlock('paragraph', 'Hallo');
    const h = toggleHeading(p);
    expect(h).toMatchObject({ kind: 'text', style: 'heading2', id: p.id });
    expect(toggleHeading(h)).toMatchObject({ style: 'paragraph' });
  });

  it('turns lines into list items and back', () => {
    const l = toggleList(newTextBlock('paragraph', 'eins\nzwei'));
    expect(toArticleDoc([l]).content?.[0]).toMatchObject({
      type: 'bulletList',
      content: [{ type: 'listItem' }, { type: 'listItem' }],
    });
    expect(toggleList(l)).toMatchObject({ kind: 'text', style: 'paragraph', text: 'eins\nzwei' });
  });
});

describe('lockedParagraphs', () => {
  it('keeps emphasis and links of a locked block', () => {
    const node = {
      type: 'paragraph' as const,
      content: [
        { type: 'text' as const, text: 'Mehr ' },
        {
          type: 'text' as const,
          text: 'hier',
          marks: [{ type: 'link' as const, attrs: { href: 'https://gruene.de' } }],
        },
      ],
    };
    expect(lockedParagraphs(node)).toEqual([
      [
        { text: 'Mehr ', bold: false, italic: false, underline: false, href: null },
        { text: 'hier', bold: false, italic: false, underline: false, href: 'https://gruene.de' },
      ],
    ]);
  });
});

describe('docKey', () => {
  it('ignores key order, as jsonb returns it', () => {
    const ours = { type: 'doc', content: [{ type: 'text', text: 'a' }] } as ArticleDoc;
    const server = { content: [{ text: 'a', type: 'text' }], type: 'doc' } as ArticleDoc;
    expect(docKey(ours)).toBe(docKey(server));
    expect(docKey(ours)).not.toBe(docKey({ type: 'doc', content: [] }));
  });
});
