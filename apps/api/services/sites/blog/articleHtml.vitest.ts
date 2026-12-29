import {
  type ArticleDoc,
  type ArticleNode,
  articleDocShapeSchema,
  articleDocSchema,
  SITE_POST_BODY_MAX,
} from '@gruenerator/contracts';
import { describe, expect, it } from 'vitest';

import { docHtmlToArticle } from './articleHtml.js';

const IMG = '/api/share/abcdef123456/preview';

const text = (value: string, ...marks: NonNullable<ArticleNode['marks']>): ArticleNode =>
  marks.length ? { type: 'text', text: value, marks } : { type: 'text', text: value };
const p = (...content: ArticleNode[]): ArticleNode => ({ type: 'paragraph', content });
const doc = (...content: ArticleNode[]): ArticleDoc => ({ type: 'doc', content });
const cell = (
  type: 'tableHeader' | 'tableCell',
  value: string,
  colspan = 1,
  rowspan = 1
): ArticleNode => ({ type, attrs: { colspan, rowspan }, content: [p(text(value))] });
const convert = (html: string, title = '') => docHtmlToArticle(html, title);

function words(node: ArticleDoc | ArticleNode): string {
  const own = 'text' in node ? (node.text ?? '') : '';
  return own + (node.content ?? []).map((child) => ` ${words(child)}`).join('');
}

describe('docHtmlToArticle', () => {
  it('h1 und h2 werden H2, h3 bis h6 werden H3', () => {
    const { body } = convert('<h1>a</h1><h2>b</h2><h3>c</h3><h4>d</h4><h6>e</h6>');
    expect(body.content?.map((node) => node.attrs?.['level'])).toEqual([2, 2, 3, 3, 3]);
  });

  it('eine erste Überschrift gleich dem Titel entfällt', () => {
    const { body } = convert('<p></p><h1>Der  Neue Radweg</h1><p>Text</p>', 'Der neue Radweg');
    expect(words(body)).not.toContain('Radweg');
    expect(words(body)).toContain('Text');
    expect(words(convert('<p>Text</p><h2>Radweg</h2>', 'Radweg').body)).toContain('Radweg');
  });

  it('Absätze, Marken, Zeilenumbruch, Link und verschachtelte Listen bleiben', () => {
    const { body, notices } = convert(
      '<p>a &lt;&amp;&gt; <strong><em><u>fett</u></em></strong><br>' +
        '<a href="https://gruene.at/?a=1&amp;b=2">Link</a></p><p></p>' +
        '<ul><li>Punkt<ol start="3"><li>drei</li></ol></li></ul>'
    );
    expect(notices).toEqual([]);
    expect(body).toEqual(
      doc(
        p(
          text('a <&> '),
          text('fett', { type: 'bold' }, { type: 'italic' }, { type: 'underline' }),
          { type: 'hardBreak' },
          text('Link', { type: 'link', attrs: { href: 'https://gruene.at/?a=1&b=2' } })
        ),
        { type: 'paragraph' },
        {
          type: 'bulletList',
          content: [
            {
              type: 'listItem',
              content: [
                p(text('Punkt')),
                {
                  type: 'orderedList',
                  attrs: { start: 3 },
                  content: [{ type: 'listItem', content: [p(text('drei'))] }],
                },
              ],
            },
          ],
        }
      )
    );
  });

  it('Bild, Nachweis, Breite, Zitatquelle, Infobox und Trennlinie kommen vollständig an', () => {
    const { body, notices } = convert(
      `<figure data-credit="Anna" data-wide="true"><img src="${IMG}" alt="Wald"><figcaption>Im Wald</figcaption></figure>` +
        '<blockquote><p>Mehr Platz</p><footer>Anna Grün</footer></blockquote>' +
        '<aside data-block="info-box"><p>ab 1 Euro<br>montags</p></aside><hr>'
    );
    expect(body.content).toEqual([
      {
        type: 'image',
        attrs: { src: IMG, alt: 'Wald', caption: 'Im Wald', credit: 'Anna', wide: true },
      },
      { type: 'blockquote', attrs: { cite: 'Anna Grün' }, content: [p(text('Mehr Platz'))] },
      {
        type: 'infoBox',
        content: [p(text('ab 1 Euro'), { type: 'hardBreak' }, text('montags'))],
      },
      { type: 'horizontalRule' },
    ]);
    expect(notices).toEqual([]);
  });

  it('Tabelle: verbundene Zellen, Zeilenumbruch und leere Zelle bleiben', () => {
    const { body } = convert(
      '<table><tr><th colspan="2">Jahr</th></tr><tr><td rowspan="2">a</td><td>b<br>c</td></tr><tr><td></td></tr></table>'
    );
    const rows = body.content?.[0]?.content?.map((row) => row.content);
    expect(rows?.[0]).toEqual([cell('tableHeader', 'Jahr', 2)]);
    expect(rows?.[1]).toEqual([
      cell('tableCell', 'a', 1, 2),
      {
        type: 'tableCell',
        attrs: { colspan: 1, rowspan: 1 },
        content: [p(text('b'), { type: 'hardBreak' }, text('c'))],
      },
    ]);
    expect(rows?.[2]?.[0]?.content).toEqual([{ type: 'paragraph' }]);
    expect(articleDocSchema.safeParse(body).success).toBe(true);
  });

  it.each([
    ['<p><s>a</s></p>', 'code'],
    ['<p><code>a</code></p>', 'code'],
    ['<pre><code>a\nb</code></pre>', 'code'],
    ['<p data-media="video"><a href="/x">v</a></p>', 'media'],
    [
      '<figure><p data-media="file"><a href="/x">v</a></p><figcaption>c</figcaption></figure>',
      'media',
    ],
    ['<img src="https://evil.example/x.png">', 'foreign_images'],
    [`<img src="${IMG}" alt="">`, 'missing_alt'],
  ])('%s meldet %s', (html, notice) => {
    expect(convert(html).notices).toEqual([notice]);
  });

  it('ein Link auf eine eigene Seite verliert nur sein Ziel', () => {
    expect(convert('<p><a href="/docs/x">v</a></p>')).toEqual({
      body: doc(p(text('v'))),
      notices: ['own_links'],
    });
  });

  it('ein leeres Dokument oder Bild ohne Adresse ergibt keinen Block und keinen Hinweis', () => {
    expect(convert('')).toEqual({ body: doc({ type: 'paragraph' }), notices: [] });
    expect(convert('<p>a</p><img src=""><img alt="x">')).toEqual({
      body: doc(p(text('a'))),
      notices: [],
    });
  });

  it('ein Text mit 50.000 Zeichen wird umgewandelt, nicht abgelehnt', () => {
    const long = 'a'.repeat(50_000);
    expect(long.length).toBeGreaterThan(SITE_POST_BODY_MAX);
    const { body } = convert(`<p>${long}</p>`);
    expect(words(body)).toContain(long);
    expect(articleDocShapeSchema.safeParse(body).success).toBe(true);
    expect(articleDocSchema.safeParse(body).success).toBe(false);
  });

  it('ein javascript:-Link kommt nicht durch', () => {
    const { body } = convert(
      '<p><a href="javascript:alert(1)">a</a> <a href="/intern">b</a> <a href="data:x">c</a> <a href=" https://gruene.at ">d</a></p>'
    );
    expect(JSON.stringify(body)).not.toContain('javascript:');
    expect(JSON.stringify(body)).not.toContain('/intern');
    expect(JSON.stringify(body)).not.toContain('data:x');
    expect(body.content?.[0]?.content?.at(-1)?.marks).toEqual([
      { type: 'link', attrs: { href: 'https://gruene.at' } },
    ]);
  });

  it('kein Wort fehlt: Unbekanntes wird zu Absätzen', () => {
    const { body } = convert(
      '<div>eins <span>zwei</span><section><p>drei</p></section></div>' +
        '<details><summary>vier</summary><p>fünf</p></details>' +
        '<ul><li><input type="checkbox" checked>sechs<p>sieben</p></li></ul>' +
        '<table><caption>acht</caption><tr><td><ul><li>neun</li></ul></td></tr></table>' +
        '<aside data-block="info-box"><h2>zehn</h2><table><tr><td>elf</td></tr></table></aside>' +
        '<script>nie</script>'
    );
    for (const word of 'eins zwei drei vier fünf sechs sieben acht neun zehn elf'.split(' ')) {
      expect(words(body)).toContain(word);
    }
    expect(words(body)).not.toContain('nie');
    expect(articleDocSchema.safeParse(body).success).toBe(true);
  });

  it('ein Bild im Absatz steht für sich', () => {
    const { body } = convert(`<p>davor <img src="${IMG}" alt="x"> danach</p>`);
    expect(body.content?.map((node) => node.type)).toEqual(['paragraph', 'image', 'paragraph']);
  });
});

describe('limits and nesting', () => {
  it('klemmt riesige verbundene Zellen', () => {
    const { body } = convert(
      '<table><tr><td colspan="1000000000" rowspan="5000">a</td></tr></table>'
    );
    expect(body.content?.[0]?.content?.[0]?.content?.[0]?.attrs).toEqual({
      colspan: 100,
      rowspan: 100,
    });
  });

  it('behält eine Zeile ohne Zellen, die von oben verbunden ist', () => {
    const { body } = convert(
      '<table><tr><td rowspan="2">a</td></tr><tr></tr><tr></tr><tr><td>b</td></tr></table>'
    );
    expect(body.content?.[0]?.content?.map((row) => row.content?.length)).toEqual([1, 0, 1]);
  });

  it.each(['div', 'span', 'ul><li', 'blockquote'])('sehr tief verschachtelt: %s', (tag) => {
    const close = tag
      .split('><')
      .reverse()
      .map((name) => `</${name}>`)
      .join('');
    const { body } = convert(
      `${`<${tag}>`.repeat(5000)}<p>eins</p><p>zwei</p><img src="${IMG}" alt="x">${close.repeat(5000)}`
    );
    expect(JSON.stringify(body)).toContain('eins');
    expect(JSON.stringify(body)).toContain('zwei');
    expect(JSON.stringify(body)).not.toContain('einszwei');
    expect(JSON.stringify(body)).toContain(IMG);
  });
});
