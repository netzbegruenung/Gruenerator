// @vitest-environment jsdom
import { BlockNoteEditor } from '@blocknote/core';
import { withCollaboration } from '@blocknote/core/yjs';
import { AIExtension } from '@blocknote/xl-ai';
import { injectHtmlIntoFragment } from '@gruenerator/shared/yjs';
import { type Node as PMNode } from 'prosemirror-model';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';

import { docsEditorSchema } from '../components/editor/schema';

import { SuggestChangesExtension } from './suggestChangesExtension';
import { setSuggestionMode } from './suggestionMode';

const toast = vi.hoisted(() => ({ info: vi.fn() }));
vi.mock('sonner', () => ({ toast }));

/* eslint-disable @typescript-eslint/no-explicit-any -- BlockNote boundary, as in storedDocCompat */
const editors: any[] = [];
beforeEach(() => vi.clearAllMocks());
afterEach(() => editors.splice(0).forEach((editor) => editor.unmount()));

function open(ydoc: Y.Doc): any {
  const awareness = {
    getStates: () => new Map(),
    getLocalState: () => ({}),
    setLocalStateField() {},
    on() {},
    off() {},
  };
  const editor = BlockNoteEditor.create(
    withCollaboration({
      schema: docsEditorSchema,
      extensions: [
        // Brings the suggestion marks.
        AIExtension(),
        SuggestChangesExtension({
          ydoc,
          getUser: () => ({ id: 'u1', name: 'Test', color: '#ff0000' }),
          subscribeUser: () => () => {},
          isAiForked: () => false,
        }),
      ],
      collaboration: {
        fragment: ydoc.getXmlFragment('doc'),
        user: { name: 'Test', color: '#ff0000' },
        provider: { awareness } as any,
      },
    } as any)
  ) as any;
  editors.push(editor);
  editor.mount(document.createElement('div'));
  return editor;
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

/** Every block and text with its suggestion marks, as the person sees it. */
function view(editor: any): string[] {
  const seen: string[] = [];
  (editor.prosemirrorState.doc as PMNode).descendants((node) => {
    const kinds = node.marks
      .map((mark) => mark.type.name)
      .filter((name) => ['insertion', 'deletion', 'modification'].includes(name));
    const name = node.isText ? node.text : `${node.type.name}${String(node.attrs.level ?? '')}`;
    seen.push([name, ...kinds].join(':'));
    return true;
  });
  return seen;
}

/** One change in suggestion mode; answers what both people see afterwards. */
async function suggest(change: (editor: any) => void) {
  const mine = new Y.Doc();
  const theirs = new Y.Doc();
  mine.on('update', (update: Uint8Array) => Y.applyUpdate(theirs, update));
  injectHtmlIntoFragment(
    mine.getXmlFragment('doc'),
    '<p>Hallo Welt</p><p>Zweiter Satz</p><h2>Titel</h2><img src="/a.png" alt="A"><p>Ende</p>'
  );
  setSuggestionMode(mine, true);
  const author = open(mine);
  const reader = open(theirs);
  await settle();
  const before = view(author);
  change(author);
  await settle();
  return { before, author: view(author), reader: view(reader) };
}

const press = (editor: any, key: string): void => {
  const { prosemirrorView } = editor;
  prosemirrorView.someProp('handleKeyDown', (handle: any) =>
    handle(prosemirrorView, new KeyboardEvent('keydown', { key }))
  );
};
const isMarked = (seen: string[]): boolean => seen.some((entry) => entry.includes(':'));

describe('suggestion mode with two people', () => {
  it.each<[string, (editor: any) => void]>([
    [
      'typed text',
      (e) => {
        e.setTextCursorPosition(e.document[0], 'end');
        e.insertInlineContent('!');
      },
    ],
    ['deleted text', (e) => e.transact((tr: any) => tr.delete(4, 7))],
    ['bold text', (e) => e.transact((tr: any) => tr.addMark(4, 7, e.pmSchema.marks.bold.create()))],
    [
      'a split paragraph',
      (e) => {
        e.setTextCursorPosition(e.document[0], 'end');
        press(e, 'Enter');
      },
    ],
  ])('shares %s as a suggestion', async (_name, change) => {
    const { author, reader } = await suggest(change);
    expect(isMarked(author)).toBe(true);
    expect(reader).toEqual(author);
    expect(toast.info).not.toHaveBeenCalled();
  });

  // #7115: these marks never leave the author's editor.
  it.each<[string, (editor: any) => void]>([
    ['the heading level', (e) => e.updateBlock(e.document[2], { props: { level: 3 } })],
    ['the block type', (e) => e.updateBlock(e.document[0], { type: 'heading' })],
    ['a deleted image', (e) => e.removeBlocks([e.document[3]])],
    [
      'an inserted image',
      (e) => e.insertBlocks([{ type: 'image', props: { url: '/b.png' } }], e.document[0], 'after'),
    ],
    [
      'an inserted empty paragraph',
      (e) => e.insertBlocks([{ type: 'paragraph' }], e.document[0], 'after'),
    ],
  ])('applies %s for both and says so', async (_name, change) => {
    const { before, author, reader } = await suggest(change);
    expect(author).not.toEqual(before);
    expect(isMarked(author)).toBe(false);
    expect(reader).toEqual(author);
    expect(toast.info).toHaveBeenCalledTimes(1);
  });

  it('says so only once', async () => {
    await suggest((e) => {
      e.removeBlocks([e.document[3]]);
      e.removeBlocks([e.document[2]]);
    });
    expect(toast.info).toHaveBeenCalledTimes(1);
  });
});
/* eslint-enable @typescript-eslint/no-explicit-any */
