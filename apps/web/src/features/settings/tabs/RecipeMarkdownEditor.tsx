/**
 * Formatierter Editor für einen Rezept-Abschnitt: Landesverbände sehen Fett,
 * Listen und Beispiele statt `**`, `-` und Backticks. Gespeichert wird
 * weiter Markdown — die Ränder dafür stehen in `recipeMarkdown.ts`.
 *
 * Ungesteuert: der Inhalt wird beim Einhängen gesetzt. Wer ihn von außen
 * ersetzen will (Verlauf, Zurücksetzen), hängt den Editor per `key` neu ein.
 */
import { cn } from '@gruenerator/shared/utils';
import { Placeholder } from '@tiptap/extensions';
import { EditorContent, useEditor, useEditorState, type Editor } from '@tiptap/react';
import { type ReactNode } from 'react';
import { FiBold, FiCode, FiItalic, FiList } from 'react-icons/fi';
import { MdFormatListNumbered } from 'react-icons/md';

import { markdownForEditor, markdownFromEditor, recipeMarkdownExtensions } from './recipeMarkdown';

function ToolbarButton({
  onClick,
  isActive,
  label,
  children,
}: {
  onClick: () => void;
  isActive: boolean;
  label: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      // Auswahl und Fokus im Editor behalten, während die Leiste geklickt wird.
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      aria-label={label}
      aria-pressed={isActive}
      title={label}
      className={cn(
        'flex h-7 items-center justify-center gap-1 rounded-sm px-1.5 text-grey-600 transition-colors hover:bg-grey-100 hover:text-foreground dark:text-grey-400 dark:hover:bg-grey-800 [&_svg]:h-4 [&_svg]:w-4',
        isActive && 'bg-primary-50 text-primary-600 dark:bg-primary-950 dark:text-primary-400'
      )}
    >
      {children}
    </button>
  );
}

function Toolbar({ editor }: { editor: Editor }) {
  const state = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e.isActive('bold'),
      italic: e.isActive('italic'),
      code: e.isActive('code'),
      bulletList: e.isActive('bulletList'),
      orderedList: e.isActive('orderedList'),
    }),
  });

  return (
    <div className="flex items-center gap-0.5 border-b border-grey-200 px-1.5 py-1 dark:border-grey-700">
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
      <ToolbarButton
        onClick={() => editor.chain().focus().toggleCode().run()}
        isActive={state.code}
        label="Als wörtliches Beispiel markieren"
      >
        <FiCode />
        <span className="text-xs">Beispiel</span>
      </ToolbarButton>
    </div>
  );
}

export default function RecipeMarkdownEditor({
  initialMarkdown,
  onChange,
  labelledBy,
  placeholder,
  readOnly = false,
}: {
  initialMarkdown: string;
  onChange?: (markdown: string) => void;
  /** Id des sichtbaren Titels — ein contenteditable ist kein `<label for>`-Ziel. */
  labelledBy: string;
  placeholder?: string;
  /** Nur anzeigen, etwa die Grünerator-Vorlage zum Vergleich. */
  readOnly?: boolean;
}) {
  const editor = useEditor({
    extensions: [
      ...recipeMarkdownExtensions,
      Placeholder.configure({ placeholder: placeholder ?? '' }),
    ],
    content: markdownForEditor(initialMarkdown),
    contentType: 'markdown',
    editable: !readOnly,
    editorProps: {
      attributes: {
        role: 'textbox',
        'aria-multiline': 'true',
        'aria-labelledby': labelledBy,
        'aria-readonly': String(readOnly),
        class: 'outline-none',
      },
    },
    immediatelyRender: true,
    onUpdate: ({ editor: e }) => onChange?.(markdownFromEditor(e.getMarkdown())),
  });

  if (!editor) return null;

  return (
    <div className="overflow-hidden rounded-md border border-grey-300 bg-background transition-colors focus-within:border-primary-500 focus-within:ring-[3px] focus-within:ring-primary-500/15 dark:border-grey-700">
      {!readOnly && <Toolbar editor={editor} />}
      <EditorContent
        editor={editor}
        className={cn(
          'max-h-[28rem] overflow-y-auto px-3 py-2 text-sm leading-relaxed',
          '[&_p]:my-1.5 [&_ul]:my-1.5 [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:my-1.5 [&_ol]:list-decimal [&_ol]:pl-5 [&_li_p]:my-0.5',
          '[&_code]:rounded [&_code]:bg-primary-50 [&_code]:px-1 [&_code]:py-0.5 [&_code]:font-sans [&_code]:text-primary-800 dark:[&_code]:bg-primary-950 dark:[&_code]:text-primary-200',
          '[&_.is-editor-empty:first-child]:before:pointer-events-none [&_.is-editor-empty:first-child]:before:float-left [&_.is-editor-empty:first-child]:before:h-0 [&_.is-editor-empty:first-child]:before:text-grey-500 [&_.is-editor-empty:first-child]:before:content-[attr(data-placeholder)]'
        )}
      />
    </div>
  );
}
