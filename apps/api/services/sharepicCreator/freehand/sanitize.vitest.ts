import { describe, expect, it } from 'vitest';

import { sanitizeSheet, sanitizeSlide } from './sanitize.js';

const PALETTE = ['#005538', '#F5F1E8', '#FFFFFF'];
const sheet = (css: string) => sanitizeSheet(css, PALETTE, new Set());

describe('sanitizeSlide', () => {
  it('keeps plain markup, classes, inline styles and stock photo references', () => {
    const { html, removed } = sanitizeSlide(
      '<!-- foto 1: snow --><div class="card a-1" style="display:flex;gap:24px"><h1>Frohes<br>Fest</h1><img src="foto:1" style="width:400px;object-fit:cover"></div>',
      PALETTE
    );
    expect(html).toBe(
      '<div class="card a-1" style="display:flex;gap:24px"><h1>Frohes<br>Fest</h1><img src="foto:1" alt="" style="width:400px;object-fit:cover"></div>'
    );
    expect(removed).toEqual([]);
  });

  it.each([
    '<script>alert(1)</script>',
    '<img src="https://evil.example/x.png">',
    '<img src="data:image/png;base64,AA">',
    '<img src=x onerror="alert(1)">',
    '<iframe src="https://evil.example"></iframe>',
    '<svg><script>1</script></svg>',
    '<link rel="stylesheet" href="https://evil.example/a.css">',
    '<meta http-equiv="refresh" content="0;url=https://evil.example">',
    '<object data="x"></object>',
    '<form action="/x"><input></form>',
    '<a href="javascript:alert(1)">x</a>',
    '<base href="https://evil.example/">',
  ])('drops %s', (evil) => {
    const { html, css } = sanitizeSlide(`<div>ok</div>${evil}`, PALETTE);
    expect(html).toBe('<div>ok</div>');
    expect(css).toBe('');
  });

  it('drops handlers, ids and every other attribute', () => {
    const { html } = sanitizeSlide(
      '<div id="ki" onclick="x()" data-a="1" title="t" srcset="a" contenteditable>ok</div>',
      PALETTE
    );
    expect(html).toBe('<div>ok</div>');
  });

  it('escapes text and quotes so nothing breaks out', () => {
    const { html } = sanitizeSlide(
      '<p>&lt;script&gt; &amp; "x"</p><div style="font-family:var(--text);width:1px&quot; onload=&quot;x">a</div>',
      PALETTE
    );
    expect(html).not.toContain('<script');
    expect(html).not.toMatch(/" onload=/);
    expect(html).toContain('&lt;script&gt; &amp; &quot;x&quot;');
  });

  it.each([
    'background:url(https://evil.example/a.png)',
    'background-image:image-set("a.png" 1x)',
    'background:u\\72l(https://evil.example)',
    'behavior:url(x.htc)',
    '--x:url(//evil.example)',
    'content:"Jetzt spenden"',
    'content:attr(class)',
    'content:counter(a)',
    'font-family:Comic Sans',
    'font:40px Arial',
    'color:hsl(0 100% 50%)',
    'direction:rtl',
    // No green faces: photos keep their own colours.
    'filter:sepia(1) hue-rotate(60deg)',
    'mix-blend-mode:multiply',
  ])('drops the declaration %s', (declaration) => {
    const { html } = sanitizeSlide(`<div style='${declaration};top:1px'>x</div>`, PALETTE);
    expect(html).not.toMatch(/evil|Jetzt|Comic|Arial|hsl|rtl|content|behavior|url|sepia|blend/);
  });

  it('moves foreign colours into the palette and keeps their alpha', () => {
    expect(sheet('.a{color:#ff0000}')).toMatch(/\.a\{color:#(005538|F5F1E8|FFFFFF)\}/);
    expect(sheet('.a{color:white;border-color:black}')).toBe(
      '.a{color:#FFFFFF;border-color:#005538}'
    );
    expect(sheet('.a{box-shadow:0 2px 8px rgba(0,0,0,0.5)}')).toBe(
      '.a{box-shadow:0 2px 8px #00553880}'
    );
    expect(sheet('.a{color:var(--creme);background:transparent;white-space:nowrap}')).toBe(
      '.a{color:var(--creme);background:transparent;white-space:nowrap}'
    );
  });

  it.each([
    '@import "https://evil.example/a.css";',
    '@font-face{font-family:x;src:url(a)}',
    ':root{--headline:Arial}',
    'body .x{display:none}',
    '& ~ div{display:none}',
    'div:has(p){display:none}',
    '.a{} } html{opacity:0}',
  ])('drops the rule %s', (rule) => {
    const out = sheet(`${rule}\n.keep{top:1px}`);
    expect(out).toContain('.keep{top:1px}');
    expect(out).not.toMatch(/import|font-face|--headline|display:none|opacity/);
  });

  it.each([
    '.a{--x:"\n}}body>div:last-child{opacity:0}#slide{.b{top:1px;--y:"}',
    ".a{--x:'\r}}p{opacity:0}.b{--y:'}",
    '.a{--x:(;}}p{opacity:0}',
    '.a{--x:[}}p{opacity:0}',
    '.a{--x:({)}}p{opacity:0}',
    '.a[title="\n}}p{opacity:0}.b[title="]{top:1px}',
  ])('lets no rule end early: %j', (css) => {
    const out = sheet(css);
    // What is left closes every string and brace in its own rule.
    expect(out).not.toMatch(/["'[(]/);
    for (const rule of out.split('\n').filter(Boolean)) expect(rule).toMatch(/^[^{}]+\{[^{}]*\}$/);
    expect(out).not.toMatch(/^\s*body/m);
  });

  it.each([
    'list-style-type:"Jetzt spenden "',
    "list-style:inside 'Jetzt'",
    'text-emphasis:"Jetzt"',
    'text-overflow:"Jetzt"',
    '--x:"Jetzt"',
  ])('drops the drawn string in %s', (declaration) => {
    expect(sheet(`.a{${declaration};top:1px}`)).toBe('.a{top:1px}');
  });

  it('keeps grid areas and plain list markers', () => {
    const css = '.a{grid-template-areas:"a b" "c d";list-style-type:decimal;content:""}';
    expect(sheet(css)).toBe(css);
  });

  it('drops a nested block and a style tag that closes early', () => {
    expect(sheet('.a{color:var(--tanne);& .b{top:1px}left:2px}')).toBe(
      '.a{color:var(--tanne);left:2px}'
    );
    const { html, css } = sanitizeSlide('<style>.a{top:1px}</style><img src=x>', PALETTE);
    expect(css).toBe('.a{top:1px}');
    expect(html).toBe('');
  });
});
