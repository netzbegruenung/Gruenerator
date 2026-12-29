// @vitest-environment jsdom
import { BlockNoteEditor } from '@blocknote/core';
import { CommentsExtension, DefaultThreadStoreAuth } from '@blocknote/core/comments';
import { withCollaboration, YjsThreadStore } from '@blocknote/core/yjs';
import { afterEach, describe, expect, it } from 'vitest';
import * as Y from 'yjs';

// The server reads comments from the shared doc; only the real editor says what lands there.
import { docSignals } from '../../../../services/hocuspocus/src/blockNoteToHtml';

import { docsEditorSchema } from '../components/editor/schema';

/* eslint-disable @typescript-eslint/no-explicit-any -- BlockNote boundary, as in storedDocCompat */
const openEditors: any[] = [];
afterEach(() => {
  openEditors.splice(0).forEach((editor) => editor.unmount());
});

async function commentedDoc() {
  const ydoc = new Y.Doc();
  const fragment = ydoc.getXmlFragment('document-store');
  const threadStore = new YjsThreadStore(
    'u1',
    ydoc.getMap('threads'),
    new DefaultThreadStoreAuth('u1', 'editor')
  );
  const awareness = {
    clientID: 1,
    getLocalState: () => ({}),
    setLocalStateField() {},
    getStates: () => new Map(),
    on() {},
    off() {},
    once() {},
  };
  const editor = BlockNoteEditor.create(
    withCollaboration({
      schema: docsEditorSchema,
      collaboration: {
        fragment,
        user: { name: 'Test', color: '#FF0000' },
        provider: { awareness } as any,
      },
      extensions: [CommentsExtension({ threadStore, resolveUsers: async () => [] })],
    }) as any
  ) as any;
  openEditors.push(editor);
  editor.mount(document.createElement('div'));
  editor.replaceBlocks(editor.document, [{ type: 'paragraph', content: 'eins zwei' }]);
  editor._tiptapEditor.commands.setTextSelection({ from: 3, to: 7 });
  await editor.getExtension('comments').createThread({
    initialComment: { body: [{ type: 'paragraph', content: 'Stimmt das?' }] },
  });
  const threadId = [...threadStore.getThreads().keys()][0]!;
  return { fragment, threadStore, threadId };
}

describe('comments in the shared doc, as the server sees them', () => {
  it('reports a comment until its thread is resolved, and again when reopened', async () => {
    const { fragment, threadStore, threadId } = await commentedDoc();
    expect(docSignals(fragment).openComments).toBe(true);
    await threadStore.resolveThread({ threadId });
    expect(docSignals(fragment).openComments).toBe(false);
    await threadStore.unresolveThread({ threadId });
    expect(docSignals(fragment).openComments).toBe(true);
  });

  it('reports nothing once the thread is deleted', async () => {
    const { fragment, threadStore, threadId } = await commentedDoc();
    await threadStore.deleteThread({ threadId });
    expect(docSignals(fragment).openComments).toBe(false);
  });
});
