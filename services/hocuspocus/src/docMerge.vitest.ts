import { injectHtmlIntoFragment } from '@gruenerator/shared/yjs';
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';

import { bestPairs, commonPairs } from './align.js';
import { blockNoteToHtml } from './blockNoteToHtml.js';
import { mergeDocHtml } from './docMerge.js';

type Spec = [name: string, attributes?: Record<string, unknown>, ...children: (Spec | Delta)[]];
type Delta = Array<{ insert: string; attributes?: Record<string, unknown> }>;

const isDelta = (child: Spec | Delta): child is Delta => typeof child[0] !== 'string';

function build(parent: Y.XmlFragment, specs: Array<Spec | Delta>): void {
  for (const spec of specs) {
    if (isDelta(spec)) {
      const text = new Y.XmlText();
      parent.push([text]);
      text.applyDelta(spec);
      continue;
    }
    const [name, attributes = {}, ...children] = spec;
    const element = new Y.XmlElement(name);
    parent.push([element]);
    for (const [key, value] of Object.entries(attributes)) {
      element.setAttribute(key, value as string);
    }
    build(element, children);
  }
}

/** One container per block; `id` names it in the assertions. */
const block = (id: string, spec: Spec, ...nested: Spec[]): Spec => [
  'blockContainer',
  { id },
  spec,
  ...(nested.length > 0 ? [['blockGroup', {}, ...nested] as Spec] : []),
];
const p = (...content: Array<Spec | Delta>): Spec => ['paragraph', {}, ...content];
const t = (insert: string, attributes?: Record<string, unknown>): Delta => [
  attributes ? { insert, attributes } : { insert },
];

function live(...blocks: Spec[]): Y.XmlFragment {
  const fragment = new Y.Doc().getXmlFragment('document-store');
  build(fragment, [['blockGroup', {}, ...blocks]]);
  return fragment;
}

function seed(html: string): Y.XmlFragment {
  const fragment = new Y.Doc().getXmlFragment('document-store');
  injectHtmlIntoFragment(fragment, html);
  return fragment;
}

/** The edit as the API sends it: the HTML before and after. */
function edit(fragment: Y.XmlFragment, change: (html: string) => string, base?: string): void {
  const before = base ?? blockNoteToHtml(fragment);
  const after = change(before);
  expect(after).not.toBe(before);
  const merged = fragment.doc!.transact(() => mergeDocHtml(fragment, before, after));
  expect(merged).toBe(true);
}

interface Plain {
  name: string;
  attributes: Record<string, unknown>;
  children: Array<Plain | Delta>;
}
const plain = (node: Y.XmlElement): Plain => ({
  name: node.nodeName,
  attributes: node.getAttributes() as Record<string, unknown>,
  children: node
    .toArray()
    .map((child) =>
      child instanceof Y.XmlText ? (child.toDelta() as Delta) : plain(child as Y.XmlElement)
    ),
});
const root = (fragment: Y.XmlFragment): Y.XmlElement => fragment.get(0) as Y.XmlElement;
const containers = (fragment: Y.XmlFragment): Plain[] => plain(root(fragment)).children as Plain[];
const ids = (fragment: Y.XmlFragment): unknown[] =>
  containers(fragment).map((container) => container.attributes.id);
const contentOf = (container: Plain | undefined): Plain => container?.children[0] as Plain;

const COMMENT = { 'comment--abc': { threadId: 't1', orphan: false } };

describe('mergeDocHtml keeps what the edit does not touch', () => {
  it('leaves every other block exactly as it was', () => {
    const others: Spec[] = [
      block('empty', p()),
      block('comment', p([{ insert: 'Ein ' }, { insert: 'Satz', attributes: COMMENT }])),
      block('image', ['image', { url: '/uploads/a (1).png', name: 'A', previewWidth: 300 }]),
      block('outside', ['image', { url: 'https://example.org/x.png', name: 'x' }]),
      block('break', ['pageBreak']),
      block('code', ['codeBlock', { language: 'typescript' }, t('const a = 1;\n\nrun();')]),
      block(
        'toggle',
        ['heading', { level: 2, isToggleable: true }, t('Aufklappen')],
        block('inside', p(t('Innen')))
      ),
      block('list', ['toggleListItem', {}, t('Punkt')], block('sub', p(t('Darunter')))),
      block('video', ['video', { url: '/uploads/v.mp4', name: 'v.mp4', previewWidth: 200 }]),
      block('table', [
        'table',
        {},
        [
          'tableRow',
          {},
          ['tableHeader', { colwidth: [120] }, ['tableParagraph', {}, t('Kopf')]],
          ['tableCell', { colwidth: [300] }, ['tableParagraph', {}, t('Zelle')]],
        ],
      ]),
    ];
    const fragment = live(block('first', p(t('Alt'))), ...others);
    const before = containers(fragment).slice(1);

    edit(fragment, (html) => html.replace('Alt', 'Neu'));

    expect(containers(fragment).slice(1)).toEqual(before);
    expect(contentOf(containers(fragment)[0]).children).toEqual([t('Neu')]);
    expect(ids(fragment)[0]).toBe('first');
  });

  it('keeps comments, colours and mentions in the edited paragraph', () => {
    const fragment = live(
      block(
        'a',
        p(
          [{ insert: 'Der ' }, { insert: 'alte Antrag', attributes: COMMENT }, { insert: ' von ' }],
          ['mention', { userId: 'u1', userName: 'Anna Berg' }],
          [
            { insert: ' ist ' },
            { insert: 'rot', attributes: { textColor: { stringValue: 'red' } } },
          ]
        )
      )
    );
    edit(fragment, (html) => html.replace('alte', 'neue').replace('ist', 'war'));
    expect(contentOf(containers(fragment)[0]).children).toEqual([
      [{ insert: 'Der ' }, { insert: 'neue Antrag', attributes: COMMENT }, { insert: ' von ' }],
      { name: 'mention', attributes: { userId: 'u1', userName: 'Anna Berg' }, children: [] },
      [{ insert: ' war ' }, { insert: 'rot', attributes: { textColor: { stringValue: 'red' } } }],
    ]);
  });

  it('writes a changed mention as text', () => {
    const fragment = live(
      block('a', p(t('Von '), ['mention', { userId: 'u1', userName: 'Anna Berg' }], t(' heute')))
    );
    edit(fragment, (html) => html.replace('Anna Berg', 'Anna Tal'));
    expect(blockNoteToHtml(fragment)).toBe('<p>Von @Anna Tal heute</p>');
  });

  it('keeps pending suggestions open', () => {
    const fragment = live(
      block(
        'a',
        p([
          { insert: 'Wir ' },
          { insert: 'wollen', attributes: { deletion: { id: 1 } } },
          { insert: 'werden', attributes: { insertion: { id: 1 } } },
          { insert: ' Radwege bauen.' },
        ])
      )
    );
    edit(fragment, (html) => html.replace('Radwege', 'Brücken'));
    expect(contentOf(containers(fragment)[0]).children).toEqual([
      [
        { insert: 'Wir ' },
        { insert: 'wollen', attributes: { deletion: { id: 1 } } },
        { insert: 'werden', attributes: { insertion: { id: 1 } } },
        { insert: ' Brücken bauen.' },
      ],
    ]);
  });

  it('keeps the alignment and the id when a paragraph becomes a heading', () => {
    const fragment = live(
      block('a', ['paragraph', { textAlignment: 'center' }, t('Titel', COMMENT)]),
      block('b', p(t('Text')))
    );
    edit(fragment, (html) => html.replace('<p>Titel</p>', '<h2>Titel</h2>'));
    const [first] = containers(fragment);
    expect(first?.attributes.id).toBe('a');
    expect(contentOf(first)).toMatchObject({
      name: 'heading',
      attributes: { level: '2', textAlignment: 'center' },
      children: [t('Titel', COMMENT)],
    });
  });

  it('keeps width and address of an image when its caption changes', () => {
    const fragment = live(
      block('a', [
        'image',
        { url: '/uploads/a (1).png', name: 'A', caption: 'Alt', previewWidth: 300 },
      ])
    );
    // As the Markdown trip writes the address.
    const base =
      '<figure><img src="/uploads/a%20(1).png" alt="A"><figcaption>Alt</figcaption></figure>';
    edit(fragment, (html) => html.replace('Alt', 'Neu'), base);
    expect(contentOf(containers(fragment)[0]).attributes).toMatchObject({
      url: '/uploads/a (1).png',
      caption: 'Neu',
      previewWidth: 300,
    });
  });

  it('keeps what someone typed since the text was read', () => {
    const fragment = live(block('a', p(t('Eins'))), block('b', p(t('Zwei Radwege bauen jetzt'))));
    const base = blockNoteToHtml(fragment);
    const second = (root(fragment).get(1) as Y.XmlElement).get(0) as Y.XmlElement;
    (second.get(0) as Y.XmlText).insert(0, 'Ganz neu: ');
    edit(fragment, (html) => html.replace('Eins', 'Uno').replace('jetzt', 'bald'), base);
    expect(blockNoteToHtml(fragment)).toBe('<p>Uno</p><p>Ganz neu: Zwei Radwege bauen bald</p>');
  });
});

describe('mergeDocHtml writes the edit', () => {
  const three = (): Y.XmlFragment =>
    live(
      block('a', p(t('Eins'))),
      block('blank', p()),
      block('b', p(t('Zwei'))),
      block('c', p(t('Drei')))
    );

  it('inserts a block at its place', () => {
    const fragment = three();
    edit(fragment, (html) => html.replace('<p>Drei</p>', '<h2>Neu</h2><p>Drei</p>'));
    expect(ids(fragment)).toEqual([
      'a',
      'blank',
      'b',
      expect.stringMatching(/^[0-9a-f-]{36}$/),
      'c',
    ]);
  });

  it('removes a block', () => {
    const fragment = three();
    edit(fragment, (html) => html.replace('<p>Zwei</p>', ''));
    expect(ids(fragment)).toEqual(['a', 'blank', 'c']);
  });

  it('moves a block with its comment', () => {
    const fragment = live(
      block('a', p(t('Eins', COMMENT))),
      block('b', p(t('Zwei'))),
      block('c', p(t('Drei')))
    );
    edit(fragment, () => '<p>Zwei</p><p>Drei</p><p>Eins</p>');
    expect(ids(fragment)).toEqual(['b', 'c', 'a']);
    expect(contentOf(containers(fragment)[2]).children).toEqual([t('Eins', COMMENT)]);
  });

  it('puts a new block after an indented one at the outer level, a like one beside it', () => {
    const indented = (): Y.XmlFragment =>
      live(block('a', p(t('Eins')), block('sub', p(t('Darunter')))));
    const heading = indented();
    edit(heading, (html) => `${html}<h2>Neu</h2>`);
    expect(containers(heading)).toHaveLength(2);
    const same = indented();
    edit(same, (html) => `${html}<p>Neu</p>`);
    expect(containers(same)).toHaveLength(1);
  });

  it('keeps indented blocks when the one above goes', () => {
    const fragment = live(
      block('a', p(t('Eins')), block('sub', p(t('Darunter', COMMENT)))),
      block('b', p(t('Zwei')))
    );
    edit(fragment, (html) => html.replace('<p>Eins</p>', ''));
    expect(ids(fragment)).toEqual(['sub', 'b']);
    expect(contentOf(containers(fragment)[0]).children).toEqual([t('Darunter', COMMENT)]);
  });

  it('indents a list item', () => {
    const fragment = live(
      block('a', ['bulletListItem', {}, t('A')]),
      block('b', ['bulletListItem', {}, t('B', COMMENT)])
    );
    edit(fragment, () => '<ul><li>A<ul><li>B</li></ul></li></ul>');
    expect(blockNoteToHtml(fragment)).toBe('<ul><li>A<ul><li>B</li></ul></li></ul>');
    expect(JSON.stringify(containers(fragment))).toContain('comment--abc');
  });

  it('adds a table column and row and keeps the cells there are', () => {
    const cell = (text: string, width: number, marks?: Record<string, unknown>): Spec => [
      'tableCell',
      { colwidth: [width] },
      ['tableParagraph', {}, t(text, marks)],
    ];
    const fragment = live(
      block('t', [
        'table',
        {},
        ['tableRow', {}, cell('A', 100), cell('B', 200, COMMENT)],
        ['tableRow', {}, cell('1', 100), cell('2', 200)],
      ])
    );
    edit(
      fragment,
      () =>
        '<table><tr><td>A</td><td>Neu</td><td>B</td></tr><tr><td>1</td><td>x</td><td>2</td></tr>' +
        '<tr><td>3</td><td>y</td><td>4</td></tr></table>'
    );
    const [first] = contentOf(containers(fragment)[0]).children as Plain[];
    expect((first?.children as Plain[]).map((c) => c.attributes.colwidth)).toEqual([
      [100],
      undefined,
      [200],
    ]);
    expect(JSON.stringify(first)).toContain('comment--abc');
    expect(blockNoteToHtml(fragment)).toContain('<td>3</td><td>y</td><td>4</td>');
  });

  it('answers false for an empty document', () => {
    const fragment = new Y.Doc().getXmlFragment('document-store');
    expect(mergeDocHtml(fragment, '', '<p>Neu</p>')).toBe(false);
    expect(fragment.length).toBe(0);
  });
});

/** Repeatable pseudo-random numbers. */
function random(start: number): (limit: number) => number {
  let state = start;
  return (limit) => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return Math.floor((state / 2147483648) * limit);
  };
}

describe('random edits', () => {
  const WORDS = 'Rad Bus Bahn Wald Fluss Stadt Land Klima und die der'.split(' ');
  const block = (next: (limit: number) => number, depth = 0): string => {
    const plainWords = (): string[] =>
      Array.from({ length: 1 + next(6) }, () => WORDS[next(WORDS.length)] ?? '');
    const words = (): string =>
      plainWords()
        .map((word) => (next(6) === 0 ? `<strong>${word}</strong>` : word))
        .join(' ');
    switch (next(8)) {
      case 0:
        return `<h${1 + next(3)}>${words()}</h1>`.replace(/<h(\d)>(.*)<\/h1>/, '<h$1>$2</h$1>');
      case 1:
      case 2: {
        const nested = depth < 2 && next(2) === 0 ? block(next, depth + 1) : '';
        return `<ul><li>${words()}${nested}</li><li>${words()}</li></ul>`;
      }
      case 3: {
        const columns = 1 + next(3);
        const row = (): string =>
          `<tr>${Array.from({ length: columns }, () => `<td>${words()}</td>`).join('')}</tr>`;
        return `<table>${row()}${next(2) ? row() : ''}</table>`;
      }
      case 4:
        return `<blockquote><p>${words()}</p><footer>${plainWords().join(' ')}</footer></blockquote>`;
      case 5:
        return `<img src="/uploads/${next(3)}.png" alt="${next(3)}">`;
      case 6:
        return '<hr>';
      default:
        return `<p>${words()}<br>${words()}</p>`;
    }
  };

  // Where HTML can say everything, the merge must give what a replacement gives.
  // Split into batches: all 400 runs in one test came close to the 5 s timeout in CI.
  it.each([0, 100, 200, 300])('ends with the text of the edit (100 runs from %i)', (first) => {
    for (let run = first; run < first + 100; run++) {
      const next = random(run + 1);
      const blocks = Array.from({ length: 1 + next(7) }, () => block(next));
      const before = blockNoteToHtml(seed(blocks.join('')));
      for (let change = 0; change <= next(3); change++) {
        const at = next(blocks.length + 1);
        const roll = next(4);
        if (roll === 0) blocks.splice(at, 0, block(next));
        else if (roll === 1 && blocks.length > 1) blocks.splice(at, 1);
        else if (roll === 2) blocks.push(...blocks.splice(0, 1));
        else {
          blocks[at % blocks.length] = (blocks[at % blocks.length] ?? '').replace(
            /Rad|Bus|und/,
            WORDS[next(WORDS.length)] ?? ''
          );
        }
      }
      const after = blockNoteToHtml(seed(blocks.join('')));
      const fragment = seed(before);
      expect(mergeDocHtml(fragment, before, after)).toBe(true);
      expect(blockNoteToHtml(fragment), `run ${run}: ${before}`).toBe(after);
    }
  });
});

describe('alignment', () => {
  it('finds a longest common subsequence', () => {
    const next = random(7);
    const word = (): string[] => Array.from({ length: next(9) }, () => 'abc'[next(3)] ?? 'a');
    for (let run = 0; run < 2000; run++) {
      const a = word();
      const b = word();
      const pairs = commonPairs(a, b);
      expect(pairs.every(([i, j]) => a[i] === b[j])).toBe(true);
      expect(
        pairs.every(([i, j], n) => n === 0 || (i > pairs[n - 1]![0] && j > pairs[n - 1]![1]))
      ).toBe(true);
      expect(pairs.length).toBe(bestPairs(a, b, (x, y) => (x === y ? 1 : 0)).length);
    }
  });
});
