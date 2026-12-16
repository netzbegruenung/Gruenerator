import { articleRichTextExtensions } from '@gruenerator/contracts/sites-richtext';
import { Editor } from '@tiptap/core';
import { afterEach, describe, expect, it } from 'vitest';

import { assistPrompt, markedPassage } from './assist';

let editor: Editor | null = null;
afterEach(() => editor?.destroy());

function open(html: string): Editor {
  editor = new Editor({ extensions: articleRichTextExtensions, content: html });
  return editor;
}

describe('markedPassage', () => {
  it('takes the whole paragraph the cursor sits in', () => {
    const e = open('<p>Erster Satz.</p><p>Zweiter Satz.</p>');
    e.commands.setTextSelection(3);
    expect(markedPassage(e)).toBe('Erster Satz.');
  });

  it('takes every block a selection touches, as whole blocks', () => {
    const e = open('<p>Erster Satz.</p><p>Zweiter Satz.</p><p>Dritter.</p>');
    e.commands.setTextSelection({ from: 5, to: 18 });
    expect(markedPassage(e)).toBe('Erster Satz.\n\nZweiter Satz.');
  });
});

describe('assistPrompt', () => {
  it('puts the task first and quotes the passage line by line', () => {
    expect(assistPrompt('kuerzer', 'Erster Satz.\n\nZweiter Satz.')).toBe(
      'Kürzer fassen, nur diese Stelle im Artikel:\n\n> Erster Satz.\n>\n> Zweiter Satz.'
    );
  });
});
