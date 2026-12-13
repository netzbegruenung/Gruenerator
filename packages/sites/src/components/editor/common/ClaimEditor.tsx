import { SITE_CLAIM_MAX } from '@gruenerator/contracts';
import { siteClaimExtensions } from '@gruenerator/contracts/sites-richtext';
import { cn } from '@gruenerator/shared/utils';
import { Collaboration } from '@tiptap/extension-collaboration';
import { CharacterCount, Placeholder } from '@tiptap/extensions';
import { EditorContent, useEditor, useEditorState } from '@tiptap/react';

import { CharCounter } from './RichTextEditor';

import type * as Y from 'yjs';

import '../../../styles/components/rich-text-editor.css';

export interface ClaimEditorProps {
  fragment: Y.XmlFragment;
  id?: string;
  onFocus?: () => void;
  onBlur?: () => void;
}

/**
 * The hero claim: one line bound to its own fragment, where the one format is „Hervorheben“ —
 * the selected word shows in the accent colour on the page. Enter does nothing (one line), and a
 * pasted text keeps all its lines, joined by spaces; past the limit Tiptap's CharacterCount cuts
 * the paste.
 */
export default function ClaimEditor({ fragment, id, onFocus, onBlur }: ClaimEditorProps) {
  const editor = useEditor(
    {
      extensions: [
        ...siteClaimExtensions,
        Placeholder.configure({ placeholder: 'Für ein Berlin, das zusammenhält' }),
        CharacterCount.configure({ limit: SITE_CLAIM_MAX }),
        Collaboration.configure({ fragment }),
      ],
      editorProps: {
        attributes: id ? { id } : {},
        handleKeyDown: (_view, event) => event.key === 'Enter',
        // A paste is taken as plain text with its lines joined, whether it came as text or as
        // HTML with one paragraph per line (the one-paragraph schema would keep only the first).
        // The `paste` meta lets CharacterCount cut a paste past the limit instead of refusing it.
        handlePaste: (view, event) => {
          const text = event.clipboardData?.getData('text/plain');
          if (!text) return false;
          const line = text.replace(/\s+/g, ' ').trim();
          view.dispatch(view.state.tr.insertText(line).setMeta('paste', true).scrollIntoView());
          return true;
        },
      },
      immediatelyRender: true,
      onFocus: () => onFocus?.(),
      onBlur: () => onBlur?.(),
    },
    [fragment]
  );
  const highlighted = useEditorState({
    editor,
    selector: ({ editor: e }) => e?.isActive('highlight') ?? false,
  });

  if (!editor) return null;

  return (
    <div className="rich-text-editor border border-grey-300 dark:border-grey-700 rounded-md bg-background-pure overflow-hidden transition-colors focus-within:border-primary-500 focus-within:ring-[3px] focus-within:ring-primary-500/15">
      <div className="flex items-center py-1 px-1.5 border-b border-grey-200 dark:border-grey-700">
        <button
          type="button"
          // Keeps the selection in the editor while the button is pressed.
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => editor.chain().focus().toggleMark('highlight').run()}
          aria-pressed={highlighted}
          className={cn(
            'h-7 rounded-sm px-2 text-sm font-medium text-grey-700 dark:text-grey-300 transition-colors hover:bg-grey-100 dark:hover:bg-grey-800',
            highlighted &&
              'bg-primary-50 dark:bg-primary-950 text-primary-600 dark:text-primary-400'
          )}
        >
          Hervorheben
        </button>
        <span className="ml-2 text-xs text-grey-500 dark:text-grey-400">
          Wort markieren, dann hervorheben
        </span>
      </div>
      <EditorContent
        editor={editor}
        className="[&_mark]:bg-transparent [&_mark]:font-bold [&_mark]:text-primary-600"
        style={{ '--rte-min-height': '3rem' } as React.CSSProperties}
      />
      <CharCounter editor={editor} maxLength={SITE_CLAIM_MAX} />
    </div>
  );
}
