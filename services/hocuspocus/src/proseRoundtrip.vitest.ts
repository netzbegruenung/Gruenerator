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

  it.each([
    ['Absatz', '<p>a<br>b<br><br>d</p>'],
    ['Überschrift', '<h2>a<br>b</h2>'],
    ['Listenpunkt, auch verschachtelt', '<ul><li>a<br>b<ul><li>c<br>d</li></ul></li></ul>'],
    ['Tabellenzelle', '<table><tr><td>a<br>b</td></tr></table>'],
  ])('Umbruch in %s übersteht zwei Rundreisen', (_name, html) => {
    const once = roundtrip(html);
    expect(once).toBe(html);
    expect(roundtrip(once)).toBe(html);
  });

  it('behält einen Umbruch zwischen zwei ausgezeichneten Stücken', () => {
    const once = roundtrip('<p><strong>a<br>b</strong></p>');
    expect(once).toBe('<p><strong>a</strong><br><strong>b</strong></p>');
    expect(roundtrip(once)).toBe(once);
  });

  it('macht aus Umbrüchen am Ende weder Leerzeile noch Block', () => {
    expect(
      roundtrip(
        '<p>a <br>\n  b<br> <br></p><p><br></p><br><h2>T<br></h2><ul><li>c<br></li><li><br></li></ul>' +
          '<table><tr><td><br></td><td>d<br></td></tr></table>'
      )
    ).toBe('<p>a<br>b</p><h2>T</h2><ul><li>c</li></ul><table><tr><td></td><td>d</td></tr></table>');
  });

  it('verliert in einer Galerie keine Unterschrift', () => {
    const once = roundtrip(
      '<figure><figure><img src="/api/a" alt=""><figcaption>A</figcaption></figure>' +
        '<figure><img src="/api/b" alt=""><figcaption>B</figcaption></figure>' +
        '<figcaption>G</figcaption></figure>'
    );
    expect(once).toBe(
      '<figure><img src="/api/a" alt=""><figcaption>A</figcaption></figure>' +
        '<figure><img src="/api/b" alt=""><figcaption>B</figcaption></figure><p>G</p>'
    );
    expect(roundtrip(once)).toBe(once);
  });

  it('behält Nachweis und Breite einer inneren figure', () => {
    expect(
      roundtrip(
        '<figure><figure data-credit="C" data-wide="true"><img src="/api/a" alt=""></figure></figure>'
      )
    ).toBe('<figure data-credit="C" data-wide="true"><img src="/api/a" alt=""></figure>');
  });

  it('liest tief verschachtelte figures ohne ladbares Bild in linearer Zeit', () => {
    const depth = 200;
    const html = `${'<figure>'.repeat(depth)}Wort${'</figure>'.repeat(depth)}`;
    const started = performance.now();
    expect(roundtrip(html)).toBe('<p>Wort</p>');
    expect(performance.now() - started).toBeLessThan(1000);
  });

  it('lässt eine führende Unterschrift ohne Bild vorne', () => {
    expect(roundtrip('<figure><figcaption>Erst</figcaption><p>Dann</p></figure>')).toBe(
      '<p>Erst</p><p>Dann</p>'
    );
  });

  it('stellt ein Bild aus der Quellenzeile neben das Zitat', () => {
    expect(
      roundtrip('<blockquote><p>q</p><footer><img src="/api/a" alt="x">Anna</footer></blockquote>')
    ).toBe('<blockquote><p>q</p><footer>Anna</footer></blockquote><img src="/api/a" alt="x">');
  });

  it('beginnt nach einem Block nicht mit einer Leerzeile', () => {
    expect(roundtrip('<p>a</p><br>text')).toBe('<p>a</p><p>text</p>');
  });

  it('beschneidet Leerzeilen um Code in einer Infobox', () => {
    const once = roundtrip('<aside data-block="info-box"><pre>\n\nc1\n\n\n</pre></aside>');
    expect(once).toBe('<aside data-block="info-box"><p>c1</p></aside>');
    expect(roundtrip(once)).toBe(once);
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
