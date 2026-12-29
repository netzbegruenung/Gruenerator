import { blockNoteToHtml, mergeDocHtml } from '@gruenerator/hocuspocus';
import { DOCUMENT_FRAGMENT_NAME, injectHtmlIntoFragment } from '@gruenerator/shared/yjs';
import { describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';

vi.mock('./docContentService.js', () => ({
  getDocumentHtml: vi.fn(async () => ({
    html: '<h1>Antrag</h1><p>Die Stadt baut Radwege. Die Stadt baut Radwege schneller.</p>',
  })),
  replaceDocumentHtml: vi.fn(),
}));

const aiObject = vi.hoisted(() => vi.fn());
vi.mock('../ai/generate.js', () => ({ aiObject }));

const {
  applyReplacements,
  describeReplacements,
  planReplacements,
  readDocumentMarkdown,
  writeDocumentMarkdown,
} = await import('./docTextEditService.js');
const transport = await import('./docContentService.js');

describe('applyReplacements', () => {
  const text = 'Begründung: Der Verkehr wächst. Fazit: Wir handeln.';

  it('replaces each unique passage', () => {
    expect(
      applyReplacements(text, [
        { alt: 'Der Verkehr wächst.', neu: 'Der Radverkehr wächst stark.' },
        { alt: 'Wir handeln.', neu: 'Wir handeln jetzt.' },
      ])
    ).toEqual({
      ok: true,
      text: 'Begründung: Der Radverkehr wächst stark. Fazit: Wir handeln jetzt.',
    });
  });

  it('refuses a passage that is missing or ambiguous', () => {
    expect(applyReplacements(text, [{ alt: 'Bus', neu: 'x' }])).toMatchObject({
      ok: false,
      error: expect.stringMatching(/steht so nicht/),
    });
    expect(applyReplacements('a b a', [{ alt: 'a', neu: 'c' }])).toMatchObject({
      ok: false,
      error: expect.stringMatching(/2×/),
    });
  });

  it('keeps $-patterns in the new text literal', () => {
    expect(applyReplacements('Preis: X', [{ alt: 'X', neu: '$& 5 €' }])).toEqual({
      ok: true,
      text: 'Preis: $& 5 €',
    });
  });
});

describe('table round trip', () => {
  it('keeps a table as HTML instead of flattening it', async () => {
    const { getDocumentHtml } = await import('./docContentService.js');
    (getDocumentHtml as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      html: '<p>Kosten</p><table><tr><td>Rad</td><td>3</td></tr></table>',
    });
    const md = await readDocumentMarkdown('d1');
    expect(md).toContain('<table>');
    expect(md).toContain('<td>Rad</td>');
  });
});

describe('writeDocumentMarkdown', () => {
  it('writes nothing when the old document cannot be read', async () => {
    vi.mocked(transport.getDocumentHtml).mockRejectedValueOnce(new Error('unreadable'));
    vi.mocked(transport.replaceDocumentHtml).mockClear();

    await expect(writeDocumentMarkdown('d1', 'neu', 'u1')).rejects.toThrow('unreadable');
    expect(transport.replaceDocumentHtml).not.toHaveBeenCalled();
  });
});

describe('readDocumentMarkdown / describeReplacements', () => {
  it('reads the document as markdown', async () => {
    expect(await readDocumentMarkdown('d1')).toMatch(/^# Antrag/);
  });

  it('shows changes as before/after, not the document', () => {
    expect(describeReplacements([{ alt: 'alt', neu: 'neu' }])).toBe(
      '- vorher: „alt"\n  nachher: „neu"'
    );
  });
});

describe('planReplacements', () => {
  const doc = 'Begründung: Der Verkehr wächst. Fazit: Wir handeln.';

  it('accepts only replacements that hit exactly one passage', async () => {
    aiObject.mockImplementation(async (call: { validate: (i: unknown) => unknown }) => {
      expect(call.validate({ ersetzungen: [{ alt: 'Bus', neu: 'x' }] })).toMatchObject({
        ok: false,
      });
      const ok = call.validate({
        ersetzungen: [{ alt: 'Wir handeln.', neu: 'Wir handeln jetzt.' }],
      });
      return { ok: true, data: (ok as { value: unknown }).value };
    });
    expect(await planReplacements(doc, 'Fazit dringlicher')).toEqual({
      ok: true,
      ersetzungen: [{ alt: 'Wir handeln.', neu: 'Wir handeln jetzt.' }],
    });
  });

  it('passes a failed plan through', async () => {
    aiObject.mockResolvedValue({ ok: false, error: 'nope' });
    expect(await planReplacements(doc, 'x')).toEqual({ ok: false, error: 'nope' });
  });
});

function seeded(html: string): Y.XmlFragment {
  const fragment = new Y.Doc().getXmlFragment(DOCUMENT_FRAGMENT_NAME);
  injectHtmlIntoFragment(fragment, html);
  return fragment;
}

/** HTML as the live document holds it after a write. */
const stored = (html: string): string => blockNoteToHtml(seeded(html));

/** One chat edit through the real converters and the real merge; only the transport is faked. */
async function chatEdit(
  before: string | Y.XmlFragment,
  edit: (markdown: string) => string
): Promise<string> {
  const fragment = typeof before === 'string' ? seeded(before) : before;
  vi.mocked(transport.getDocumentHtml).mockImplementation(async () => ({
    html: blockNoteToHtml(fragment),
    source: 'yjs',
    live: true,
  }));
  vi.mocked(transport.replaceDocumentHtml).mockImplementation(async (_id, next, opts) => {
    expect(mergeDocHtml(fragment, opts.baseHtml ?? '', next)).toBe(true);
    return { html: blockNoteToHtml(fragment), live: true };
  });
  await writeDocumentMarkdown('d1', edit(await readDocumentMarkdown('d1')), 'u1');
  return blockNoteToHtml(fragment);
}

describe('chat edit writes only what it changes', () => {
  it('makes a bold first line of a rewrite the heading', async () => {
    const after = await chatEdit('<p>Alt</p>', () => '**Pressemitteilung**\n\nNeuer Text');
    expect(after).toBe('<h1>Pressemitteilung</h1><p>Neuer Text</p>');
  });

  it('leaves a bold first line that was already there alone', async () => {
    const html = '<p><strong>Notiz</strong></p><p>Text</p>';
    const after = await chatEdit(html, (md) => md.replace('Text', 'Neuer Text'));
    expect(after).toBe(html.replace('Text', 'Neuer Text'));
  });

  // #7112: text that starts with `<` was taken for finished HTML.
  it('reads the Markdown of a document that starts with a table', async () => {
    const html =
      '<table><tr><td>Rad</td></tr></table><h2>Titel</h2><p>Text <strong>fett</strong></p>';
    const after = await chatEdit(html, (md) => md.replace('Text', 'Neuer Text'));
    expect(after).toBe(html.replace('Text', 'Neuer Text'));
  });

  // #7118: header cells became bold with every edit, merged cells came apart.
  it('leaves header cells and merged cells as they are', async () => {
    const fragment = seeded(
      '<p>Alt</p><table><tr><th colspan="2">Kopf</th></tr><tr><td>a</td><td>b</td></tr></table>'
    );
    const header = (
      ((fragment.get(0) as Y.XmlElement).get(1) as Y.XmlElement).get(0) as Y.XmlElement
    ).firstChild as Y.XmlElement;
    const text = ((header.get(0) as Y.XmlElement).get(0) as Y.XmlElement).get(0) as Y.XmlText;
    text.format(0, text.length, { bold: null });
    const before = blockNoteToHtml(fragment);
    expect(before).toContain('<th colspan="2">Kopf</th>');
    expect(await chatEdit(fragment, (md) => md.replace('Alt', 'Neu'))).toBe(
      before.replace('Alt', 'Neu')
    );
  });

  // #7116
  it('keeps every node it does not change, comments and ids included', async () => {
    const fragment = seeded(
      '<p>Alt</p><p>Ein Satz mit Kommentar.</p><pre><code>run();</code></pre>' +
        '<img src="/uploads/a (1).png" alt="A"><aside data-block="info-box"><p>Gut zu wissen</p></aside>'
    );
    const group = fragment.get(0) as Y.XmlElement;
    const blockAt = (index: number): Y.XmlElement =>
      (group.get(index) as Y.XmlElement).get(0) as Y.XmlElement;
    (blockAt(1).get(0) as Y.XmlText).format(4, 4, { comment: { threadId: 't1' } });
    blockAt(2).setAttribute('language', 'typescript');
    blockAt(3).setAttribute('previewWidth', 300 as unknown as string);
    const nodes = group.toArray();
    const rest = nodes.slice(1).map((node) => node.toJSON() as unknown);

    await chatEdit(fragment, (md) => md.replace('Alt', 'Neu'));

    expect(group.toArray()).toEqual(nodes);
    expect(group.toArray().every((node, index) => node === nodes[index])).toBe(true);
    expect(nodes.slice(1).map((node) => node.toJSON() as unknown)).toEqual(rest);
    expect(blockNoteToHtml(fragment)).toMatch(/^<p>Neu<\/p>/);
  });
});

describe('chat edit keeps what Markdown cannot say', () => {
  const article =
    '<p>Alt</p>' +
    '<figure data-credit="Foto: A. Berg" data-wide="true"><img src="/api/share/t/preview?w=800&amp;h=600" alt="Rad"><figcaption>Am Fluss</figcaption></figure>' +
    '<blockquote><p>Wir fahren.</p><footer>Jo Kern, Stadtrat</footer></blockquote>';

  it('leaves image, credit, width and quote source alone', async () => {
    const before = stored(article);
    expect(before).toBe(article);
    const after = await chatEdit(article, (md) => md.replace('Alt', 'Neu'));
    expect(after).toBe(article.replace('Alt', 'Neu'));
  });

  it('keeps each credit when the same picture occurs twice', async () => {
    const twice =
      '<p>Alt</p><figure data-credit="Eins"><img src="/uploads/a (1).png" alt=""></figure>' +
      '<p>Mitte</p><figure data-credit="Zwei"><img src="/uploads/a (1).png" alt=""></figure>';
    const after = await chatEdit(twice, (md) => md.replace('Alt', 'Neu'));
    expect(after.match(/data-credit="[^"]*"/g)).toEqual([
      'data-credit="Eins"',
      'data-credit="Zwei"',
    ]);
  });

  it('does not hand the old credit to an exchanged picture', async () => {
    const after = await chatEdit(article, (md) =>
      md.replace('/api/share/t/preview', '/api/share/neu/preview')
    );
    expect(after).toContain('/api/share/neu/preview');
    expect(after).not.toContain('data-credit');
    expect(after).not.toContain('data-wide');
  });

  it('takes a dropped caption as an edit and keeps the credit', async () => {
    const after = await chatEdit(article, (md) => md.replace(' "Am Fluss"', ''));
    expect(after).not.toContain('figcaption');
    expect(after).toContain('data-credit="Foto: A. Berg" data-wide="true"');
  });

  it.each([
    ['quotes', 'Das &quot;neue&quot; Rad'],
    ['backslashes and typed entities', 'C:\\ und &amp;amp; mehr'],
  ])('carries a caption with %s through the Markdown trip', async (_name, caption) => {
    const html = `<p>Alt</p><figure><img src="/uploads/b.png" alt="B"><figcaption>${caption}</figcaption></figure>`;
    const before = stored(html);
    const after = await chatEdit(html, (md) => md.replace('Alt', 'Neu'));
    expect(after).toBe(before.replace('Alt', 'Neu'));
  });

  it('keeps a dash list in a quote as text', async () => {
    const quote = '<p>Alt</p><blockquote><p>Ziele:<br>– Rad<br>– Bus</p></blockquote>';
    const after = await chatEdit(quote, (md) => md.replace('Alt', 'Neu'));
    expect(after).toBe(quote.replace('Alt', 'Neu'));
  });

  const box = (inner: string) => `<aside data-block="info-box"><p>${inner}</p></aside>`;

  it.each([
    ['plain text', box('Gut zu wissen')],
    [
      'bold, links and several lines',
      box(
        '<strong>Baubeginn:</strong> Mai<br><a href="https://taz.de/x">mehr</a> <em>dazu</em><br>Ende'
      ),
    ],
    [
      'text that looks like Markdown',
      box(
        '# kein Titel<br>- keine Liste<br>1. keine Liste<br>&gt; kein Zitat<br>---<br>===<br>~~~<br>**nicht fett** _nicht_ `nicht` [a](b) &lt;b&gt; &amp;amp; C:\\'
      ),
    ],
    ['text that looks like the marker', box('[!info]<br>&gt; [!info]')],
    ['a dash line at the end', box('Zitat<br>— Jo Kern')],
    [
      'two boxes and a quote in a row',
      box('Eins') + box('Zwei') + '<blockquote><p>Q</p></blockquote>',
    ],
    ['a box indented below a list item', `<ul><li>Punkt${box('Innen')}</li></ul>`],
    ['an empty line', box('a<br><br>b')],
    ['two empty lines, in bold', box('<strong>a<br><br><br>b</strong>')],
    ['breaks at its ends', box('<br>a<br><br>b<br>')],
    ['a quote with empty lines', '<blockquote><p>a<br><br>b<br><br><br>c</p></blockquote>'],
    ['a quote with breaks at its ends', '<blockquote><p><br>a<br><br>b<br></p></blockquote>'],
    [
      'a sourced quote with an empty line',
      '<blockquote><p>a<br><br>b</p><footer>Jo</footer></blockquote>',
    ],
  ])('leaves an info box or quote with %s byte for byte', async (_name, html) => {
    const article = `<p>Alt</p>${html}<p>Ende</p>`;
    const before = stored(article);
    const after = await chatEdit(article, (md) => md.replace('Alt', 'Neu'));
    expect(after).toBe(before.replace('Alt', 'Neu'));
  });

  it('writes an info box as `> [!info]`', async () => {
    vi.mocked(transport.getDocumentHtml).mockImplementation(async () => ({
      html: box('Eins<br>Zwei'),
      source: 'yjs',
      live: true,
    }));
    expect(await readDocumentMarkdown('d1')).toBe('> [!info]\n> Eins  \n> Zwei');
  });

  it.each([['[!info]<br>bleibt ein Zitat'], ['[!info]'], ['[!INFO] auch so']])(
    'keeps the quote %s a quote',
    async (inner) => {
      const quote = `<p>Alt</p><blockquote><p>${inner}</p></blockquote>`;
      const after = await chatEdit(quote, (md) => md.replace('Alt', 'Neu'));
      expect(after).toBe(quote.replace('Alt', 'Neu'));
    }
  );

  it('reads a newly written `> [!info]` as an info box', async () => {
    const after = await chatEdit('<p>Alt</p>', (md) => `${md}\n\n> [!INFO]\n> Neu im Kasten`);
    expect(after).toContain(box('Neu im Kasten'));
  });

  it('keeps quote lines that start with an em dash as text, and real sources as sources', async () => {
    const quotes =
      '<p>Alt</p>' +
      '<blockquote><p>— Rad<br>— Bus</p></blockquote>' +
      '<blockquote><p>Wir bauen Radwege<br>— und zwar jetzt.</p></blockquote>' +
      '<blockquote><p>Erstens.<br>— Und zweitens kommt das.</p></blockquote>' +
      '<blockquote><p>Wir fahren.</p><footer>Jo Kern</footer></blockquote>';
    expect(stored(quotes)).toBe(quotes);
    const after = await chatEdit(quotes, (md) => md.replace('Alt', 'Neu'));
    expect(after).toBe(quotes.replace('Alt', 'Neu'));
  });

  it('tells a source from the same words as text by what stands before them', async () => {
    const quotes =
      '<p>Alt</p>' +
      '<blockquote><p>Eins<br>— Jo Kern</p></blockquote>' +
      '<blockquote><p>Zwei</p><footer>Jo Kern</footer></blockquote>';
    const after = await chatEdit(quotes, (md) => md.replace('Alt', 'Neu'));
    expect(after).toBe(quotes.replace('Alt', 'Neu'));
  });

  it('keeps the line as text when the words before it are edited', async () => {
    const after = await chatEdit(
      '<blockquote><p>Wir bauen Radwege<br>— und zwar jetzt.</p></blockquote>',
      (md) => md.replace('Radwege', 'Brücken')
    );
    expect(after).toBe('<blockquote><p>Wir bauen Brücken<br>— und zwar jetzt.</p></blockquote>');
  });

  it('reads a newly written `> — Name` as the source', async () => {
    const after = await chatEdit('<p>Alt</p><blockquote><p>Wir fahren.</p></blockquote>', (md) =>
      md.replace('> Wir fahren.', '> Wir fahren.\n>\n> — Jo Kern')
    );
    expect(after).toContain('<blockquote><p>Wir fahren.</p><footer>Jo Kern</footer></blockquote>');
  });

  it('keeps a link in a quote’s last line', async () => {
    const linked =
      '<p>Alt</p><blockquote><p>Zitat<br>— <a href="https://taz.de/x">taz</a></p></blockquote>';
    const after = await chatEdit(linked, (md) => md.replace('Alt', 'Neu'));
    expect(after).toBe(linked.replace('Alt', 'Neu'));
  });
});
