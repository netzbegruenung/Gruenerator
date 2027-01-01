import { DOCUMENT_FRAGMENT_NAME, injectHtmlIntoFragment } from '@gruenerator/shared/yjs';
import * as Y from 'yjs';
import { describe, expect, it } from 'vitest';

import { markdownToHtml } from '../markdown/index.js';
import { validateAndSanitizeHtml } from '../tiptap/contentConverter.js';

import { ensureHtml } from './contentNormalization.js';

/**
 * The HTML→Yjs seed converter feeds the BlockNote editor. These lock the fidelity
 * that agent-generated documents depend on: inline marks (bold/italic/code) and
 * links must survive into the Yjs state instead of being flattened to plain text.
 */

interface SeededBlock {
  type: string;
  level: string | null;
  delta: Array<{ insert: string; attributes?: Record<string, unknown> }>;
}

function seedBlocks(html: string): { blocks: SeededBlock[]; fragmentLength: number } {
  const doc = new Y.Doc();
  const fragment = doc.getXmlFragment(DOCUMENT_FRAGMENT_NAME);
  injectHtmlIntoFragment(fragment, html);

  const blocks: SeededBlock[] = [];
  if (fragment.length > 0) {
    const group = fragment.get(0) as Y.XmlElement;
    for (let i = 0; i < group.length; i++) {
      const container = group.get(i) as Y.XmlElement;
      const block = container.get(0) as Y.XmlElement;
      // A divider has no content.
      const xmlText = block.length > 0 ? (block.get(0) as Y.XmlText) : null;
      blocks.push({
        type: block.nodeName,
        level: block.getAttribute('level') ?? null,
        delta: xmlText?.toDelta() ?? [],
      });
    }
  }
  return { blocks, fragmentLength: fragment.length };
}

describe('injectHtmlIntoFragment — inline fidelity', () => {
  it('preserves bold, italic and inline code as marks (not plain text)', () => {
    const { blocks } = seedBlocks(
      '<p>Die <strong>Grünen</strong> fordern <em>mehr</em> und <code>code</code>.</p>'
    );
    expect(blocks).toHaveLength(1);
    expect(blocks[0].type).toBe('paragraph');
    expect(blocks[0].delta).toEqual([
      { insert: 'Die ' },
      { insert: 'Grünen', attributes: { bold: {} } },
      { insert: ' fordern ' },
      { insert: 'mehr', attributes: { italic: {} } },
      { insert: ' und ' },
      { insert: 'code', attributes: { code: {} } },
      { insert: '.' },
    ]);
  });

  it('preserves links with their href', () => {
    const { blocks } = seedBlocks('<p>Mehr auf <a href="https://gruene.de">unserer Seite</a>.</p>');
    expect(blocks[0].delta).toEqual([
      { insert: 'Mehr auf ' },
      { insert: 'unserer Seite', attributes: { link: { href: 'https://gruene.de' } } },
      { insert: '.' },
    ]);
  });

  it('parses headings with their level and keeps inline marks inside them', () => {
    const { blocks } = seedBlocks('<h2>Ein <strong>Titel</strong></h2>');
    expect(blocks[0].type).toBe('heading');
    expect(blocks[0].level).toBe('2');
    expect(blocks[0].delta).toEqual([
      { insert: 'Ein ' },
      { insert: 'Titel', attributes: { bold: {} } },
    ]);
  });

  it('preserves marks inside list items', () => {
    const { blocks } = seedBlocks(
      '<ul><li>Punkt mit <strong>Fokus</strong></li><li>zwei</li></ul>'
    );
    expect(blocks.map((b) => b.type)).toEqual(['bulletListItem', 'bulletListItem']);
    expect(blocks[0].delta).toEqual([
      { insert: 'Punkt mit ' },
      { insert: 'Fokus', attributes: { bold: {} } },
    ]);
  });

  it('keeps plain text unformatted (no stray attributes)', () => {
    const { blocks } = seedBlocks('<p>Nur Text.</p>');
    expect(blocks[0].delta).toEqual([{ insert: 'Nur Text.' }]);
  });

  it('does not seed a group for empty/blank html', () => {
    expect(seedBlocks('').fragmentLength).toBe(0);
    expect(seedBlocks('   ').fragmentLength).toBe(0);
  });
});

describe('injectHtmlIntoFragment — tables', () => {
  it('seeds a real BlockNote table with header cells and inline marks', () => {
    const doc = new Y.Doc();
    const fragment = doc.getXmlFragment(DOCUMENT_FRAGMENT_NAME);
    injectHtmlIntoFragment(
      fragment,
      '<table><thead><tr><th>Partei</th><th>Anteil</th></tr></thead>' +
        '<tbody><tr><td><strong>Grüne</strong></td><td>11,6 %</td></tr><tr><td>SPD</td></tr></tbody></table>'
    );

    const table = ((fragment.get(0) as Y.XmlElement).get(0) as Y.XmlElement).get(0) as Y.XmlElement;
    expect(table.nodeName).toBe('table');
    const rows = table.toArray() as Y.XmlElement[];
    expect(rows.map((row) => row.nodeName)).toEqual(['tableRow', 'tableRow', 'tableRow']);
    const cells = rows.map((row) => row.toArray() as Y.XmlElement[]);
    expect(cells.map((row) => row.map((cell) => cell.nodeName))).toEqual([
      ['tableHeader', 'tableHeader'],
      ['tableCell', 'tableCell'],
      // A short row is padded to the table width.
      ['tableCell', 'tableCell'],
    ]);
    const text = (cell: Y.XmlElement) =>
      ((cell.get(0) as Y.XmlElement).get(0) as Y.XmlText).toDelta() as SeededBlock['delta'];
    expect((cells[0]![0]!.get(0) as Y.XmlElement).nodeName).toBe('tableParagraph');
    expect(text(cells[0]![0]!)).toEqual([{ insert: 'Partei', attributes: { bold: {} } }]);
    expect(text(cells[1]![0]!)).toEqual([{ insert: 'Grüne', attributes: { bold: {} } }]);
    expect(text(cells[2]![1]!)).toEqual([]);
  });
});

describe('injectHtmlIntoFragment — code blocks', () => {
  it('seeds <pre> as a codeBlock and keeps its line breaks and escaped characters', () => {
    const { blocks } = seedBlocks(
      '<p>Vorher</p><pre><code class="language-ts">if (a &lt; b) {\n  run();\n}\n</code></pre><p>Nachher</p>'
    );
    expect(blocks.map((b) => b.type)).toEqual(['paragraph', 'codeBlock', 'paragraph']);
    expect(blocks[1].delta).toEqual([{ insert: 'if (a < b) {\n  run();\n}' }]);
  });

  // Video 03.11.2026: a chat answer with a fenced Antrag, sent to
  // POST /api/docs/from-export by „Im Editor öffnen". The editor showed the
  // sentence before the fence and the sources — the Antrag itself was gone.
  it('keeps a fenced block of a chat answer on the from-export path', () => {
    const answer =
      'Hier ist die überarbeitete Fassung:\n\n---\n\n```\n' +
      'Der Rat der Stadt Meckenheim möge beschließen:\n\n' +
      '1. Die Verwaltung wird beauftragt, eine Aufstellung vorzulegen\n' +
      '   - Sämtliche Ist-Kosten des Fuhrparks\n\nBegründung\n```\n\n## Quellen\n\n- [1] Stadtlohn';
    const { blocks } = seedBlocks(validateAndSanitizeHtml(ensureHtml(answer)));
    expect(blocks.map((b) => b.type)).toEqual([
      'paragraph',
      'divider',
      'codeBlock',
      'heading',
      'bulletListItem',
    ]);
    expect(blocks[2].delta[0]?.insert).toContain(
      'möge beschließen:\n\n1. Die Verwaltung wird beauftragt'
    );
  });
});

// Ein Bild aus dem Gespräch im Dokument (06.11.2026): das <img> fiel beim Seed weg,
// das Dokument öffnete ohne Bild.
describe('injectHtmlIntoFragment — images', () => {
  it('seeds a top-level <img> as a BlockNote image block between its neighbours', () => {
    const doc = new Y.Doc();
    const fragment = doc.getXmlFragment(DOCUMENT_FRAGMENT_NAME);
    injectHtmlIntoFragment(
      fragment,
      '<h1>Blühwiesen</h1><img src="/api/share/tok/download" alt="KI-generiertes Bild"><p>Text</p>'
    );
    const group = fragment.get(0) as Y.XmlElement;
    const blocks = Array.from(
      { length: group.length },
      (_, i) => (group.get(i) as Y.XmlElement).get(0) as Y.XmlElement
    );
    expect(blocks.map((b) => b.nodeName)).toEqual(['heading', 'image', 'paragraph']);
    expect(blocks[1]!.getAttribute('url')).toBe('/api/share/tok/download');
    expect(blocks[1]!.getAttribute('name')).toBe('KI-generiertes Bild');
    expect(blocks[1]!.length).toBe(0);
  });

  it.each([
    '<img alt="x"><p>Text</p>',
    '<img src="https://tracker.example/p.gif"><p>Text</p>',
    '<img src="//tracker.example/p.gif"><p>Text</p>',
    '<img src="javascript:alert(1)"><p>Text</p>',
  ])('seeds no image for %s — only our own addresses', (html) => {
    const doc = new Y.Doc();
    const fragment = doc.getXmlFragment(DOCUMENT_FRAGMENT_NAME);
    injectHtmlIntoFragment(fragment, html);
    const group = fragment.get(0) as Y.XmlElement;
    expect(group.length).toBe(1);
  });
});

describe('checklists', () => {
  it('stores the tick as a boolean, the editor reads the string "false" as ticked', () => {
    const doc = new Y.Doc();
    const fragment = doc.getXmlFragment(DOCUMENT_FRAGMENT_NAME);
    injectHtmlIntoFragment(
      fragment,
      "<ul><li><input type='checkbox'>Offen</li><li><input type='checkbox' checked>Fertig</li></ul>"
    );
    const group = fragment.get(0) as Y.XmlElement;
    const ticks = [0, 1].map(
      (i) => ((group.get(i) as Y.XmlElement).get(0) as Y.XmlElement).getAttributes()['checked']
    );
    expect(ticks).toEqual([false, true]);
  });
});

/** The seeded blocks as an indented outline: `type: text`, children two spaces deeper. */
function outline(html: string): string[] {
  const doc = new Y.Doc();
  const fragment = doc.getXmlFragment(DOCUMENT_FRAGMENT_NAME);
  injectHtmlIntoFragment(fragment, html);
  const lines: string[] = [];
  const walk = (group: Y.XmlElement, depth: number): void => {
    for (const container of group.toArray() as Y.XmlElement[]) {
      const [block, children] = container.toArray() as Y.XmlElement[];
      const text = block!
        .toArray()
        .flatMap((node) =>
          node instanceof Y.XmlText ? (node.toDelta() as SeededBlock['delta']) : []
        )
        .map((op) => op.insert)
        .join('');
      lines.push(`${'  '.repeat(depth)}${block!.nodeName}: ${text}`);
      if (children) walk(children, depth + 1);
    }
  };
  if (fragment.length > 0) walk(fragment.get(0) as Y.XmlElement, 0);
  return lines;
}

// Until 26.12.2026 the converter matched blocks with regular expressions and dropped
// what they did not know, without an error: the document just opened shorter.
describe('injectHtmlIntoFragment — nothing visible is lost', () => {
  it('keeps every line of an imported Markdown file', () => {
    const markdown =
      '# Antrag\n\n- Punkt A\n  - Unterpunkt A1\n  - Unterpunkt A2\n- Punkt B\n\n' +
      '#### Begründung im Detail\n\nText.\n\n3. Drittens\n4. Viertens\n';
    expect(outline(markdownToHtml(markdown))).toEqual([
      'heading: Antrag',
      'bulletListItem: Punkt A',
      '  bulletListItem: Unterpunkt A1',
      '  bulletListItem: Unterpunkt A2',
      'bulletListItem: Punkt B',
      'heading: Begründung im Detail',
      'paragraph: Text.',
      'numberedListItem: Drittens',
      'numberedListItem: Viertens',
    ]);
  });

  it('keeps three list levels, mixed kinds, and the item after them', () => {
    expect(
      outline(
        '<ol><li>1<ul><li>1a<ol><li>1a1</li></ol></li><li>1b</li></ul></li><li>2</li></ol><p>Ende</p>'
      )
    ).toEqual([
      'numberedListItem: 1',
      '  bulletListItem: 1a',
      '    numberedListItem: 1a1',
      '  bulletListItem: 1b',
      'numberedListItem: 2',
      'paragraph: Ende',
    ]);
  });

  it('starts a numbered list at its own number', () => {
    const doc = new Y.Doc();
    const fragment = doc.getXmlFragment(DOCUMENT_FRAGMENT_NAME);
    injectHtmlIntoFragment(fragment, '<ol start="3"><li>c</li><li>d</li></ol>');
    const starts = ((fragment.get(0) as Y.XmlElement).toArray() as Y.XmlElement[]).map((c) =>
      (c.get(0) as Y.XmlElement).getAttribute('start')
    );
    // A number: BlockNote adds to it, and a string would read "31" after "3".
    expect(starts).toEqual([3, undefined]);
  });

  it.each([4, 5, 6])('keeps a level %i heading', (level) => {
    const { blocks } = seedBlocks(`<h${level}>Titel</h${level}>`);
    expect(blocks).toEqual([
      { type: 'heading', level: String(level), delta: [{ insert: 'Titel' }] },
    ]);
  });

  it('keeps a list whose tag carries attributes', () => {
    expect(outline('<ul class="x"><li>a</li></ul>')).toEqual(['bulletListItem: a']);
  });

  it('keeps text in unknown wrappers and loose text between blocks', () => {
    expect(
      outline('<div>Im Div</div><section><p>P</p>lose <b>Zeile</b></section><p>Ende</p>')
    ).toEqual(['paragraph: Im Div', 'paragraph: P', 'paragraph: lose Zeile', 'paragraph: Ende']);
  });

  it('keeps the paragraphs of a quote and of a list item apart', () => {
    // One quote, a line per paragraph; the outline joins the lines' texts.
    expect(outline('<blockquote><p>Eins</p><p>Zwei</p></blockquote>')).toEqual(['quote: EinsZwei']);
    expect(outline('<ul><li><p>Eins</p><p>Zwei</p></li></ul>')).toEqual([
      'bulletListItem: Eins',
      '  paragraph: Zwei',
    ]);
  });

  it('keeps the space between two formatted words', () => {
    expect(outline('<p><strong>Grüne</strong> <em>Politik</em></p>')).toEqual([
      'paragraph: Grüne Politik',
    ]);
  });

  it('decodes named and numeric entities once', () => {
    expect(outline('<p>5&nbsp;&euro; &ndash; &#8222;ja&#8220; &amp;lt;</p>')).toEqual([
      'paragraph: 5 € – „ja“ &lt;',
    ]);
  });

  it('keeps our own image inside a paragraph', () => {
    expect(outline('<p>Vor<img src="/api/share/t/preview" alt="B">nach</p>')).toEqual([
      'paragraph: Vor',
      'image: ',
      'paragraph: nach',
    ]);
  });

  it('keeps a document that is only an image', () => {
    expect(outline('<img src="/api/share/t/preview" alt="B">')).toEqual(['image: ']);
  });

  it('keeps checkboxes on their own item, not on the parent of a nested one', () => {
    expect(
      outline(
        '<ul><li><input type="checkbox" checked> erledigt</li>' +
          '<li>Thema<ul><li><input type="checkbox"> offen</li></ul></li></ul>'
      )
    ).toEqual(['checkListItem: erledigt', 'bulletListItem: Thema', '  checkListItem: offen']);
  });

  it('drops scripts and styles', () => {
    expect(outline('<style>p{}</style><script>alert(1)</script><p>Text</p>')).toEqual([
      'paragraph: Text',
    ]);
  });

  // Hocuspocus answers such a write as "nothing parsed" or recovers it paragraph by paragraph.
  it('seeds nothing for text without any block tag', () => {
    expect(outline('Nur Text')).toEqual([]);
    expect(outline('Zeile <strong>fett</strong>')).toEqual([]);
  });
});

describe('injectHtmlIntoFragment — merged cells', () => {
  it('keeps colspan and rowspan and pads only what is really missing', () => {
    const fragment = new Y.Doc().getXmlFragment(DOCUMENT_FRAGMENT_NAME);
    injectHtmlIntoFragment(
      fragment,
      '<table><tr><td rowspan="2">A</td><td colspan="2">B</td></tr><tr><td>1</td><td>2</td></tr>' +
        '<tr><td>x</td></tr></table>'
    );
    const table = ((fragment.get(0) as Y.XmlElement).get(0) as Y.XmlElement).get(0) as Y.XmlElement;
    const spans = (table.toArray() as Y.XmlElement[]).map((row) =>
      (row.toArray() as Y.XmlElement[]).map((cell) => cell.getAttributes())
    );
    expect(spans).toEqual([
      [{ rowspan: 2 }, { colspan: 2 }],
      [{}, {}],
      [{}, {}, {}],
    ]);
  });
});
