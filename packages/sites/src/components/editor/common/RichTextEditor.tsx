import { isSafeLinkHref } from '@gruenerator/contracts';
import { siteRichTextExtensions } from '@gruenerator/contracts/sites-richtext';
import { cn } from '@gruenerator/shared/utils';
import { Collaboration } from '@tiptap/extension-collaboration';
import { ListKeymap } from '@tiptap/extension-list';
import { CharacterCount, Placeholder } from '@tiptap/extensions';
import { EditorContent, useEditor, useEditorState, type Editor } from '@tiptap/react';
import { FiBold, FiItalic, FiLink, FiList, FiUnderline } from 'react-icons/fi';
import { MdFormatListNumbered } from 'react-icons/md';

import type * as Y from 'yjs';

import '../../../styles/components/rich-text-editor.css';

export interface RichTextEditorProps {
  fragment: Y.XmlFragment;
  onFocus?: () => void;
  onBlur?: () => void;
  placeholder?: string;
  /** Plain-text character limit (CharacterCount semantics, matches server-side getRichTextLength). */
  maxLength: number;
  minHeight?: string;
  /** Forwarded to the editable element so a `<label htmlFor>` can target it. */
  id?: string;
}

interface ToolbarButtonProps {
  onClick: () => void;
  isActive: boolean;
  label: string;
  children: React.ReactNode;
}

export function ToolbarButton({ onClick, isActive, label, children }: ToolbarButtonProps) {
  return (
    <button
      type="button"
      // preventDefault keeps the editor selection/focus while clicking the toolbar
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      aria-label={label}
      aria-pressed={isActive}
      title={label}
      className={cn(
        'flex items-center justify-center w-7 h-7 border-none rounded-sm cursor-pointer bg-transparent text-grey-600 dark:text-grey-400 transition-colors hover:bg-grey-100 dark:hover:bg-grey-800 hover:text-foreground [&_svg]:w-4 [&_svg]:h-4',
        isActive && 'bg-primary-50 dark:bg-primary-950 text-primary-600 dark:text-primary-400'
      )}
    >
      {children}
    </button>
  );
}

/** Asks for a target and sets or removes the link on the selection; unsafe targets are refused. */
function editLink(editor: Editor) {
  const current = (editor.getAttributes('link')['href'] as string | undefined) ?? '';
  const input = window.prompt(
    'Adresse des Links (leer lassen, um den Link zu entfernen)',
    current || 'https://'
  );
  if (input === null) return;
  const value = input.trim();
  if (!value) {
    editor.chain().focus().extendMarkRange('link').unsetLink().run();
    return;
  }
  const href = /^[a-z][a-z\d+.-]*:/i.test(value) ? value : `https://${value}`;
  if (!isSafeLinkHref(href)) {
    window.alert(
      'Dieser Link ist nicht erlaubt. Bitte eine Adresse mit https://, mailto: oder tel: eingeben.'
    );
    return;
  }
  editor.chain().focus().extendMarkRange('link').setLink({ href }).run();
}

/**
 * The formatting bar of site rich text. `leading` and `trailing` add buttons of a richer node
 * set (headings, quote, picture in blog articles) around the shared ones.
 */
export function RichTextToolbar({
  editor,
  leading,
  trailing,
}: {
  editor: Editor;
  leading?: React.ReactNode;
  trailing?: React.ReactNode;
}) {
  const state = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e.isActive('bold'),
      italic: e.isActive('italic'),
      underline: e.isActive('underline'),
      link: e.isActive('link'),
      bulletList: e.isActive('bulletList'),
      orderedList: e.isActive('orderedList'),
    }),
  });

  return (
    <div className="flex flex-wrap items-center gap-0.5 py-1 px-1.5 border-b border-grey-200 dark:border-grey-700">
      {leading}
      <ToolbarButton
        onClick={() => editor.chain().focus().toggleBold().run()}
        isActive={state.bold}
        label="Fett"
      >
        <FiBold />
      </ToolbarButton>
      <ToolbarButton
        onClick={() => editor.chain().focus().toggleItalic().run()}
        isActive={state.italic}
        label="Kursiv"
      >
        <FiItalic />
      </ToolbarButton>
      <ToolbarButton
        onClick={() => editor.chain().focus().toggleUnderline().run()}
        isActive={state.underline}
        label="Unterstrichen"
      >
        <FiUnderline />
      </ToolbarButton>
      <ToolbarButton onClick={() => editLink(editor)} isActive={state.link} label="Link">
        <FiLink />
      </ToolbarButton>
      <ToolbarButton
        onClick={() => editor.chain().focus().toggleBulletList().run()}
        isActive={state.bulletList}
        label="Aufzählung"
      >
        <FiList />
      </ToolbarButton>
      <ToolbarButton
        onClick={() => editor.chain().focus().toggleOrderedList().run()}
        isActive={state.orderedList}
        label="Nummerierte Liste"
      >
        <MdFormatListNumbered />
      </ToolbarButton>
      {trailing}
    </div>
  );
}

export function CharCounter({ editor, maxLength }: { editor: Editor; maxLength: number }) {
  const characters = useEditorState({
    editor,
    // Reads the editor it was given, not the snapshot's: after a rebuild (StrictMode, another
    // fragment) the snapshot still holds the destroyed one until the next transaction, whose
    // storage is gone, so the counter stood at 0.
    selector: () =>
      (editor.storage.characterCount as { characters(): number } | undefined)?.characters() ?? 0,
  });

  return (
    <div
      className={cn(
        'text-xs text-grey-500 dark:text-grey-400 text-right py-1 px-2',
        characters > maxLength * 0.9 && 'text-yellow-600',
        characters >= maxLength && 'text-red-600'
      )}
    >
      {characters} / {maxLength} Zeichen
    </div>
  );
}

/**
 * Bound to a Y.XmlFragment of the site draft through the Collaboration extension: remote edits
 * and the shared undo history come from Yjs, so there is no `UndoRedo` here.
 */
export default function RichTextEditor({
  fragment,
  onFocus,
  onBlur,
  placeholder,
  maxLength,
  minHeight,
  id,
}: RichTextEditorProps) {
  const editor = useEditor(
    {
      extensions: [
        ...siteRichTextExtensions,
        ListKeymap,
        Placeholder.configure({ placeholder: placeholder ?? '' }),
        CharacterCount.configure({ limit: maxLength }),
        Collaboration.configure({ fragment }),
      ],
      editorProps: { attributes: id ? { id } : {} },
      immediatelyRender: true,
      onFocus: () => onFocus?.(),
      onBlur: () => onBlur?.(),
    },
    [fragment]
  );

  if (!editor) return null;

  return (
    <div className="rich-text-editor border border-grey-300 dark:border-grey-700 rounded-md bg-background-pure overflow-hidden transition-colors focus-within:border-primary-500 focus-within:ring-[3px] focus-within:ring-primary-500/15">
      <RichTextToolbar editor={editor} />
      <EditorContent
        editor={editor}
        style={{ '--rte-min-height': minHeight ?? '120px' } as React.CSSProperties}
      />
      <CharCounter editor={editor} maxLength={maxLength} />
    </div>
  );
}
