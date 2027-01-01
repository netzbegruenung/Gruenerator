import { blockNoteToHtml } from '@gruenerator/hocuspocus';
import { DOCUMENT_FRAGMENT_NAME, injectHtmlIntoFragment } from '@gruenerator/shared/yjs';
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';

import { ensureHtml } from './contentNormalization.js';
import { docHtmlToMarkdown, docHtmlToText } from './docHtml.js';

function documentHtml(html: string): string {
  const fragment = new Y.Doc().getXmlFragment(DOCUMENT_FRAGMENT_NAME);
  injectHtmlIntoFragment(fragment, html);
  return blockNoteToHtml(fragment);
}

// A targeted edit from the chat (`applyDocumentReplacements`) writes the whole
// document back through Markdown, however small the change was.
describe('a chat edit leaves the rest of the document as it was', () => {
  it.each([
    ['headings', '<h1>Titel</h1><h5>Fünf</h5><p>Text</p>'],
    [
      'marks',
      '<p>Ein <strong>fettes</strong>, <em>kursives</em>, <u>unterstrichenes</u>, <s>altes</s> <code>Wort</code>.</p>',
    ],
    ['links', '<p>Mehr <a href="https://gruene.de/?a=1&amp;b=2">auf der Seite</a>.</p>'],
    [
      'nested lists',
      '<ul><li>A<ol start="3"><li>A1</li><li>A2</li></ol></li><li>B</li></ul><p>Ende</p>',
    ],
    [
      'checklists',
      '<ul><li><input type="checkbox" checked>erledigt</li><li><input type="checkbox">offen</li></ul>',
    ],
    ['code', '<pre><code>if (a &lt; b) {\n  run();\n\n}</code></pre><p>Danach</p>'],
    [
      'tables',
      '<p>Vor</p><table><tr><th><strong>K</strong></th><th><strong>W</strong></th></tr><tr><td>R &amp; D</td><td>3</td></tr></table><p>Nach</p>',
    ],
    ['images', '<p>Vor</p><img src="/api/share/t/preview" alt="Bild"><p>Nach</p>'],
    [
      'markup typed as text',
      '<p>Das Tag &lt;b&gt;fett&lt;/b&gt;, 3 &lt; 4, R&amp;D, &amp;amp; und *Stern*.</p>',
    ],
    [
      'captions',
      '<figure><img src="/uploads/a.png" alt="A"><figcaption>Am Fluss</figcaption></figure><p>Nach</p>',
    ],
    ['quote sources', '<blockquote><p>Wir fahren.</p><footer>Jo Kern</footer></blockquote>'],
  ])('%s', (_name, html) => {
    const before = documentHtml(html);
    expect(before).toBe(html);
    expect(documentHtml(ensureHtml(docHtmlToMarkdown(before)))).toBe(before);
  });
});

describe('docHtmlToMarkdown', () => {
  it('writes captions and quote sources in the article Markdown forms', () => {
    expect(
      docHtmlToMarkdown(
        '<figure data-credit="X"><img src="/a.png" alt="A"><figcaption>Am Fluss</figcaption></figure>' +
          '<blockquote><p>Wir fahren.</p><footer>Jo Kern</footer></blockquote>'
      )
    ).toBe('![A](/a.png "Am Fluss")\n\n> Wir fahren.\n> \n> — Jo Kern');
  });
});

describe('docHtmlToText', () => {
  it('decodes entities once and keeps blocks and cells apart', () => {
    expect(
      docHtmlToText(
        '<h1>R&amp;D</h1><p>3 &lt; 4<br>&amp;lt;</p><table><tr><td>a</td><td>b</td></tr></table>'
      )
    ).toBe('R&D 3 < 4 &lt; a b');
    expect(docHtmlToText('<p>Wort<strong>teil</strong></p>')).toBe('Wortteil');
    expect(docHtmlToText('')).toBe('');
  });
});
