import { type Editor } from '@tiptap/react';
import { lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import RealArticleBodyEditor from './ArticleBodyEditor';

// Without `act`, as in the browser: it would skip the pause React makes before it replaces a
// fallback, and that pause is the case under test.
const actGlobal = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
const actBefore = actGlobal.IS_REACT_ACT_ENVIRONMENT;
beforeEach(() => {
  actGlobal.IS_REACT_ACT_ENVIRONMENT = false;
});
afterEach(() => {
  actGlobal.IS_REACT_ACT_ENVIRONMENT = actBefore;
});

it('hands over only a live editor when it replaces a fallback that just showed (#7086)', async () => {
  // The page loads the editor lazily. React keeps a fallback for up to 300 ms, with the editor
  // already rendered; Tiptap destroys an editor whose effects have not run after 1 ms.
  const ArticleBodyEditor = lazy(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
    return { default: RealArticleBodyEditor };
  });
  const handed: boolean[] = [];
  let current: Editor | null = null;
  const onReady = (editor: Editor | null) => {
    current = editor;
    if (editor) handed.push(editor.isDestroyed);
  };
  const container = document.body.appendChild(document.createElement('div'));
  const root = createRoot(container);
  root.render(
    <Suspense fallback="lädt">
      <ArticleBodyEditor
        initial={{ type: 'doc', content: [{ type: 'paragraph' }] }}
        onChange={() => {}}
        onReady={onReady}
      />
    </Suspense>
  );
  await vi.waitFor(() => expect(current?.isDestroyed).toBe(false), { timeout: 3000 });
  expect(handed).not.toContain(true);
  root.unmount();
  container.remove();
});
