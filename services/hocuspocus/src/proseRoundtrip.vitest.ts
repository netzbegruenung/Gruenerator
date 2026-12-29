import { injectHtmlIntoFragment } from '@gruenerator/shared/yjs';
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';

import { blockNoteToHtml } from './blockNoteToHtml.js';

function seed(html: string): Y.XmlFragment {
  const fragment = new Y.Doc().getXmlFragment('document-store');
  injectHtmlIntoFragment(fragment, html);
  return fragment;
}

/** HTML → document → HTML, as a chat edit sends a document. */
const roundtrip = (html: string): string => blockNoteToHtml(seed(html));

/** The first element of each block. */
const blocksOf = (fragment: Y.XmlFragment): Y.XmlElement[] =>
  ((fragment.get(0) as Y.XmlElement).toArray() as Y.XmlElement[]).map(
    (container) => container.get(0) as Y.XmlElement
  );

const attributesOf = (block: Y.XmlElement) => block.getAttributes() as Record<string, unknown>;

describe('prose round trip', () => {
  it.each([
    [
      'Bild',
      '<figure data-credit="Foto: Anna" data-wide="true"><img src="/api/share/t/preview" alt="Radweg"><figcaption>Am Fluss</figcaption></figure>',
    ],
    [
      'Bild nur mit Nachweis',
      '<figure data-credit="A &amp; &quot;B&quot;"><img src="/api/share/t/preview" alt=""></figure>',
    ],
    ['Bild nur breit', '<figure data-wide="true"><img src="/api/share/t/preview" alt=""></figure>'],
    [
      'Zitat',
      '<blockquote><p>So <strong>geht</strong> es</p><footer>Anna, Sprecherin</footer></blockquote>',
    ],
    ['Zitat ohne Quelle', '<blockquote><p>So geht es</p></blockquote>'],
    [
      'Zitat mit Zeilen',
      '<blockquote><p>Eins<br><br>Drei</p><footer>&lt;Anna&gt;</footer></blockquote>',
    ],
    ['Zitat nur mit Quelle', '<blockquote><p></p><footer>Anna</footer></blockquote>'],
    ['Infobox', '<aside data-block="info-box"><p>Baubeginn<br>Mai</p></aside>'],
    ['Trennlinie', '<p>a</p><hr><p>b</p>'],
    [
      'Unsplash',
      '<img src="https://images.unsplash.com/photo-1500530855697?ixid=M3wxMjA3" alt="Rad">',
    ],
  ])('%s übersteht zwei Rundreisen', (_name, html) => {
    const once = roundtrip(html);
    expect(once).toBe(html);
    expect(roundtrip(once)).toBe(html);
  });

  it('schreibt die Attribute in den Typen, die BlockNote speichert', () => {
    const [plain, wide, quote, box, divider] = blocksOf(
      seed(
        '<img src="/api/a" alt="x" title="Titel">' +
          '<figure data-wide="true" data-credit="C"><img src="/api/b" alt="y" title="T"><figcaption>Cap</figcaption></figure>' +
          '<blockquote><p>q</p></blockquote><aside data-block="info-box"><p>i<br>j</p></aside><hr>'
      )
    );
    expect(attributesOf(plain!)).toMatchObject({ caption: 'Titel', credit: '', wide: false });
    expect(attributesOf(wide!)).toMatchObject({ caption: 'Cap', credit: 'C', wide: true });
    expect([quote!.nodeName, attributesOf(quote!)['cite']]).toEqual(['quote', '']);
    expect(box!.nodeName).toBe('infoBox');
    // A line break is a node of its own, as the editor stores it.
    expect(box!.toArray().map((node) => (node as Y.XmlElement).nodeName ?? 'text')).toEqual([
      'text',
      'hardBreak',
      'text',
    ]);
    expect([divider!.nodeName, divider!.length]).toEqual(['divider', 0]);
  });

  it('Infobox mit zwei Absätzen und einer Liste: vier Zeilen, kein Wort fehlt', () => {
    expect(
      roundtrip(
        '<aside data-block="info-box">\n  <p>Erstens</p>\n  <p>Zweitens</p>\n  <ul>\n    <li>Drittens</li>\n    <li><strong>Viertens</strong></li>\n  </ul>\n</aside>'
      )
    ).toBe(
      '<aside data-block="info-box"><p>Erstens<br>Zweitens<br>– Drittens<br>– <strong>Viertens</strong></p></aside>'
    );
  });

  it('Zitat: was keine Zeile sein kann, steht daneben und geht nicht verloren', () => {
    expect(
      roundtrip(
        '<blockquote><h2>Kopf</h2><img src="/api/a" alt="x"><pre>c1\nc2</pre><footer>Anna</footer></blockquote>'
      )
    ).toBe(
      '<blockquote><p>Kopf</p></blockquote><img src="/api/a" alt="x">' +
        '<blockquote><p>c1<br>c2</p><footer>Anna</footer></blockquote>'
    );
  });

  it('speichert Codezeilen in einer Infobox als Zeilenumbrüche', () => {
    const [box] = blocksOf(seed('<aside data-block="info-box"><pre>c1\n\nc2</pre></aside>'));
    expect(
      box!.toArray().map((node) => (node instanceof Y.XmlText ? node.toString() : 'break'))
    ).toEqual(['c1', 'break', 'break', 'c2']);
  });

  it('liest ein anderes <aside> wie bisher', () => {
    expect(roundtrip('<aside><p>a</p><p>b</p></aside>')).toBe('<p>a</p><p>b</p>');
  });

  it('behält eine Bildunterschrift ohne ladbares Bild als Text', () => {
    expect(
      roundtrip(
        '<figure><img src="https://evil.example/p.gif"><figcaption>Wort</figcaption></figure>'
      )
    ).toBe('<p>Wort</p>');
  });

  it('lädt weiterhin keine fremden Bilder', () => {
    expect(roundtrip('<p>a</p><img src="https://evil.example/p.gif" alt="x">')).not.toContain(
      'evil.example'
    );
  });
});
