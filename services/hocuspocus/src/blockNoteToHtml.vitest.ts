import { injectHtmlIntoFragment } from '@gruenerator/shared/yjs';
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';

import { blockNoteToHtml } from './blockNoteToHtml.js';

type Marks = Record<string, unknown>;
type Attributes = Record<string, unknown>;

function newFragment(): Y.XmlFragment {
  return new Y.Doc().getXmlFragment('document-store');
}

/** Adds a block in its container, as the editor does; returns the block. */
function addBlock(
  parent: Y.XmlFragment,
  name: string,
  attributes: Attributes = {},
  runs: Array<[string, Marks?]> = []
): Y.XmlElement {
  const container = new Y.XmlElement('blockContainer');
  parent.push([container]);
  const block = new Y.XmlElement(name);
  container.push([block]);
  for (const [key, value] of Object.entries(attributes)) block.setAttribute(key, value as string);
  if (runs.length > 0) {
    const text = new Y.XmlText();
    block.push([text]);
    text.applyDelta(runs.map(([insert, attributes = {}]) => ({ insert, attributes })));
  }
  return block;
}

/** One paragraph with the given runs. */
function paragraph(...runs: Array<[string, Marks?]>): string {
  const fragment = newFragment();
  addBlock(fragment, 'paragraph', {}, runs);
  return blockNoteToHtml(fragment);
}

/** HTML → document → HTML. */
function roundTrip(html: string): string {
  const fragment = newFragment();
  injectHtmlIntoFragment(fragment, html);
  return blockNoteToHtml(fragment);
}

describe('blockNoteToHtml — track-changes suggestion marks', () => {
  it('drops deleted content entirely (never leaks into export/preview)', () => {
    expect(paragraph(['Hallo '], ['geloescht', { deletion: { id: 1 } }], ['Welt'])).toBe(
      '<p>Hallo Welt</p>'
    );
    expect(paragraph(['A'], ['fett', { bold: {}, deletion: { id: 4 } }], ['B'])).toBe('<p>AB</p>');
  });

  it('unwraps insertions and modifications, keeping the text', () => {
    expect(paragraph(['Hallo '], ['neu', { insertion: { id: 2 } }])).toBe('<p>Hallo neu</p>');
    expect(paragraph(['Text', { modification: { id: 3 } }])).toBe('<p>Text</p>');
    expect(paragraph(['A', { bold: {} }], ['B', { bold: {}, insertion: { id: 5 } }])).toBe(
      '<p><strong>AB</strong></p>'
    );
  });

  // y-prosemirror stores marks that may overlap under a hashed name.
  it('knows a mark by its name without the hash', () => {
    expect(paragraph(['weg', { 'deletion--abc123': {} }], ['da', { 'bold--x/y': {} }])).toBe(
      '<p><strong>da</strong></p>'
    );
  });
});

describe('blockNoteToHtml — content survives being read and written back', () => {
  it.each([
    ['headings', '<h1>Eins</h1><h4>Vier</h4>'],
    [
      'marks',
      '<p><strong>fett</strong> <em>kursiv</em> <u>unter</u> <s>durch</s> <code>code</code></p>',
    ],
    [
      'links',
      '<p>Mehr <a href="https://gruene.de/?a=1&amp;b=2">hier <strong>jetzt</strong></a></p>',
    ],
    [
      'nested and mixed lists',
      '<ul><li>A<ol start="3"><li>A1</li><li>A2</li></ol></li><li>B</li></ul><ol><li>C</li></ol>',
    ],
    [
      'checklists',
      '<ul><li><input type="checkbox" checked>erledigt</li><li><input type="checkbox">offen</li></ul>',
    ],
    ['code with line breaks', '<pre><code>if (a &lt; b) {\n  run();\n}</code></pre>'],
    [
      'tables',
      '<table><tr><th><strong>Partei</strong></th></tr><tr><td><em>Grüne</em></td></tr></table>',
    ],
    ['own images', '<img src="/api/share/t/preview" alt="Ein &quot;Bild&quot;">'],
    ['escaped markup', '<p>&lt;b&gt;kein Tag&lt;/b&gt; &amp;amp; R&amp;D</p>'],
  ])('%s', (_name, html) => {
    expect(roundTrip(html)).toBe(html);
  });
});

describe('blockNoteToHtml — documents the editor wrote', () => {
  it('reads boolean checkbox states and the strings older imports stored', () => {
    const fragment = newFragment();
    for (const checked of [true, 'true', false, 'false']) {
      addBlock(fragment, 'checkListItem', { checked }, [['x']]);
    }
    expect(blockNoteToHtml(fragment)).toBe(
      '<ul><li><input type="checkbox" checked>x</li><li><input type="checkbox" checked>x</li>' +
        '<li><input type="checkbox">x</li><li><input type="checkbox">x</li></ul>'
    );
  });

  it('keeps mentions and line breaks inside a paragraph', () => {
    const fragment = newFragment();
    const block = addBlock(fragment, 'paragraph', {}, [['Frag ']]);
    const mention = new Y.XmlElement('mention');
    const tail = new Y.XmlText();
    block.push([mention, new Y.XmlElement('hardBreak'), tail]);
    mention.setAttribute('userName', 'Kim <3');
    tail.insert(0, 'danke');
    expect(blockNoteToHtml(fragment)).toBe('<p>Frag @Kim &lt;3<br>danke</p>');
  });

  it('converts quotes, dividers, toggles and files', () => {
    const fragment = newFragment();
    addBlock(fragment, 'quote', {}, [['Zitat']]);
    addBlock(fragment, 'divider');
    addBlock(fragment, 'toggleListItem', {}, [['auf']]);
    addBlock(fragment, 'file', { url: '/api/f/1', name: 'plan.pdf' });
    addBlock(fragment, 'video', { url: '/api/f/2', name: 'clip.mp4' });
    addBlock(fragment, 'audio', { url: '', name: 'ton.mp3' });
    addBlock(fragment, 'image', { url: 'https://a.de/b.png', name: 'b', caption: 'Foto: Kim' });
    expect(blockNoteToHtml(fragment)).toBe(
      '<blockquote><p>Zitat</p></blockquote><hr><ul><li>auf</li></ul>' +
        '<p data-media="file"><a href="/api/f/1">plan.pdf</a></p>' +
        '<p data-media="video"><a href="/api/f/2">clip.mp4</a></p>' +
        '<p data-media="audio">ton.mp3</p>' +
        '<figure><img src="https://a.de/b.png" alt="b"><figcaption>Foto: Kim</figcaption></figure>'
    );
  });

  it('keeps blocks indented below a paragraph', () => {
    const fragment = newFragment();
    const block = addBlock(fragment, 'paragraph', {}, [['oben']]);
    const group = new Y.XmlElement('blockGroup');
    (block.parent as Y.XmlElement).push([group]);
    addBlock(group, 'paragraph', {}, [['unten']]);
    expect(blockNoteToHtml(fragment)).toBe('<p>oben</p><p>unten</p>');
  });

  it('keeps merged table cells', () => {
    const fragment = newFragment();
    const row = new Y.XmlElement('tableRow');
    addBlock(fragment, 'table').push([row]);
    const cell = new Y.XmlElement('tableCell');
    row.push([cell]);
    cell.setAttribute('colspan', 2 as unknown as string);
    cell.setAttribute('rowspan', 1 as unknown as string);
    expect(blockNoteToHtml(fragment)).toBe('<table><tr><td colspan="2"></td></tr></table>');
  });
});

// Whoever may write can create elements and marks of any name through raw Yjs updates.
describe('blockNoteToHtml — nothing from the document becomes markup', () => {
  it('escapes markup typed as text', () => {
    expect(paragraph(['<img src=x onerror="alert(1)">'])).toBe(
      '<p>&lt;img src=x onerror="alert(1)"&gt;</p>'
    );
  });

  it('unwraps unknown elements and marks, keeping their text', () => {
    const fragment = newFragment();
    addBlock(fragment, 'iframe', { srcdoc: '<script>alert(1)</script>' }, [
      ['bleibt', { script: { src: 'x' }, bold: { onclick: 'alert(1)' } }],
    ]);
    expect(blockNoteToHtml(fragment)).toBe('<strong>bleibt</strong>');
  });

  it('never copies a value into a tag unescaped', () => {
    const fragment = newFragment();
    addBlock(fragment, 'heading', { level: '1" onmouseover="alert(1)' }, [['x']]);
    addBlock(fragment, 'image', { url: '/a" onerror="alert(1)', name: '' });
    expect(blockNoteToHtml(fragment)).toBe(
      '<h1>x</h1><img src="/a&quot; onerror=&quot;alert(1)" alt="">'
    );
  });

  it.each([
    'javascript:alert(1)',
    ' JaVaScRiPt:alert(1)',
    'java\nscript:alert(1)',
    'data:text/html,x',
  ])('drops the address %j', (url) => {
    expect(paragraph(['Text', { link: { href: url } }])).toBe('<p>Text</p>');
    const fragment = newFragment();
    addBlock(fragment, 'image', { url, name: 'Bild' });
    expect(blockNoteToHtml(fragment)).toBe('<p>Bild</p>');
  });
});
