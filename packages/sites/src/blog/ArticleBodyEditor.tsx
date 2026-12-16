import {
  type ArticleDoc,
  type ArticleNode,
  isSafeLinkHref,
  SITE_POST_BODY_MAX,
} from '@gruenerator/contracts';
import { articleRichTextExtensions } from '@gruenerator/contracts/sites-richtext';
import { cn } from '@gruenerator/shared/utils';
import { Popover, PopoverContent, PopoverTrigger } from '@gruenerator/ui';
import { ListKeymap } from '@tiptap/extension-list';
import { CharacterCount, Dropcursor, Placeholder, UndoRedo } from '@tiptap/extensions';
import { EditorContent, useEditor, useEditorState, type Editor } from '@tiptap/react';
import { BubbleMenu, FloatingMenu } from '@tiptap/react/menus';
import { useEffect, useState } from 'react';
import { FiBold, FiItalic, FiLink, FiPlus } from 'react-icons/fi';

import { addBlock, ARTICLE_BLOCKS } from './editor/articleBlocks';
import { ASSIST_ACTIONS, type AssistAction } from './editor/assist';
import { ArticleBlockKeys } from './editor/blockCommands';
import { BlockMenu, SlashMenuKeys, slashQueryOf, useSlashMenu } from './editor/BlockMenu';
import { EditorPicture, EditorQuote } from './editor/nodeViews';

import '../styles/components/article-editor.css';

export interface ArticleBodyEditorProps {
  /** The text when the editor mounts; later changes come from the editor itself. */
  initial: ArticleDoc;
  onChange: (doc: ArticleDoc) => void;
  /** The editor, once there: the page's library, outline and sidebar act on it. */
  onReady: (editor: Editor | null) => void;
  /** Grünerieren on the marked text; without it (no chat) the bar has no such button. */
  onAssist?: ((action: AssistAction) => void) | null;
  id?: string;
  readOnly?: boolean;
}

/** A picture still waiting for its image is not part of the saved text. */
export function withoutEmptyPictures(doc: ArticleDoc): ArticleDoc {
  const keep = (nodes: readonly ArticleNode[]): ArticleNode[] =>
    nodes
      .filter((node) => node.type !== 'image' || Boolean(node.attrs?.['src']))
      .map((node) => (node.content ? { ...node, content: keep(node.content) } : node));
  return { ...doc, content: keep(doc.content ?? []) };
}

/** The editor's own picture and quote replace the plain ones of the stored set. */
const extensions = [
  ...articleRichTextExtensions.map((extension) =>
    extension.name === 'image'
      ? EditorPicture
      : extension.name === 'blockquote'
        ? EditorQuote
        : extension
  ),
  ListKeymap,
  UndoRedo,
  Dropcursor.configure({ color: '#46962b', width: 3 }),
  Placeholder.configure({
    placeholder: ({ node }) =>
      node.type.name === 'heading'
        ? 'Überschrift'
        : node.type.name === 'paragraph'
          ? 'Schreib los oder tippe / für einen Block'
          : '',
  }),
  CharacterCount.configure({ limit: SITE_POST_BODY_MAX }),
  ArticleBlockKeys,
  SlashMenuKeys,
];

function LinkField({ editor, onDone }: { editor: Editor; onDone: () => void }) {
  const current: unknown = editor.getAttributes('link')['href'];
  const [href, setHref] = useState(typeof current === 'string' ? current : '');
  const [error, setError] = useState('');
  const apply = () => {
    const value = href.trim();
    if (!value) {
      editor.chain().focus().extendMarkRange('link').unsetLink().run();
      onDone();
      return;
    }
    const target = /^(https?:|mailto:|tel:)/.test(value) ? value : `https://${value}`;
    if (!isSafeLinkHref(target)) {
      setError('Nur Adressen mit https://, mailto: oder tel:');
      return;
    }
    editor.chain().focus().extendMarkRange('link').setLink({ href: target }).run();
    onDone();
  };
  return (
    <div className="flex flex-col gap-1 border-t border-grey-200 p-1.5 dark:border-grey-700">
      <div className="flex gap-xs">
        <input
          // eslint-disable-next-line jsx-a11y/no-autofocus -- opened to type the address now
          autoFocus
          aria-label="Link-Adresse"
          placeholder="Adresse einfügen"
          value={href}
          onChange={(event) => setHref(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              apply();
            }
            if (event.key === 'Escape') onDone();
          }}
          className="article-field min-w-56"
        />
        <button type="button" className="article-pill is-filled" onClick={apply}>
          Setzen
        </button>
      </div>
      {error && <p className="m-0 text-xs text-red-700">{error}</p>}
    </div>
  );
}

/** The bar over marked text: emphasis, link and Grünerieren. */
function SelectionBar({
  editor,
  onAssist,
}: {
  editor: Editor;
  onAssist: ArticleBodyEditorProps['onAssist'];
}) {
  const [panel, setPanel] = useState<'link' | 'assist' | null>(null);
  const state = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e.isActive('bold'),
      italic: e.isActive('italic'),
      link: e.isActive('link'),
    }),
  });
  return (
    <BubbleMenu
      editor={editor}
      options={{ placement: 'top', offset: 8, onHide: () => setPanel(null) }}
      shouldShow={({ editor: e, state: s }) =>
        e.isEditable && !s.selection.empty && s.selection.$from.parent.inlineContent
      }
      className="article-pop"
    >
      <div role="toolbar" aria-label="Text bearbeiten" className="flex items-center gap-0.5 p-1">
        <button
          type="button"
          className={cn('article-icon-button', state.bold && 'is-on')}
          aria-label="Fett"
          aria-pressed={state.bold}
          onClick={() => editor.chain().focus().toggleBold().run()}
        >
          <FiBold aria-hidden />
        </button>
        <button
          type="button"
          className={cn('article-icon-button', state.italic && 'is-on')}
          aria-label="Kursiv"
          aria-pressed={state.italic}
          onClick={() => editor.chain().focus().toggleItalic().run()}
        >
          <FiItalic aria-hidden />
        </button>
        <button
          type="button"
          className={cn('article-icon-button', (state.link || panel === 'link') && 'is-on')}
          aria-label="Link"
          aria-expanded={panel === 'link'}
          onClick={() => setPanel(panel === 'link' ? null : 'link')}
        >
          <FiLink aria-hidden />
        </button>
        {onAssist && (
          <>
            <span aria-hidden className="mx-0.5 h-6 w-px bg-grey-200 dark:bg-grey-700" />
            <button
              type="button"
              className={cn('article-text-button is-brand', panel === 'assist' && 'is-on')}
              aria-expanded={panel === 'assist'}
              onClick={() => setPanel(panel === 'assist' ? null : 'assist')}
            >
              Grünerieren
            </button>
          </>
        )}
      </div>
      {panel === 'link' && <LinkField editor={editor} onDone={() => setPanel(null)} />}
      {panel === 'assist' && onAssist && (
        <div className="flex flex-col border-t border-grey-200 p-1 dark:border-grey-700">
          {ASSIST_ACTIONS.map((action) => (
            <button
              key={action.id}
              type="button"
              className="article-menu-item"
              onClick={() => {
                setPanel(null);
                onAssist(action.id);
              }}
            >
              {action.label}
            </button>
          ))}
        </div>
      )}
    </BubbleMenu>
  );
}

/** The „+“ in front of an empty line: the blocks to put there. */
function EmptyLineAdd({ editor }: { editor: Editor }) {
  const [open, setOpen] = useState(false);
  return (
    <FloatingMenu
      editor={editor}
      options={{ placement: 'left', offset: 12 }}
      shouldShow={({ editor: e, state }) => {
        const { $from, empty } = state.selection;
        return (
          e.isEditable &&
          empty &&
          $from.depth === 1 &&
          $from.parent.type.name === 'paragraph' &&
          $from.parent.content.size === 0
        );
      }}
    >
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button type="button" className="article-add-button" aria-label="Block einfügen">
            <FiPlus aria-hidden />
          </button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-72 p-1.5">
          <BlockMenu
            blocks={ARTICLE_BLOCKS}
            onPick={(block) => {
              setOpen(false);
              addBlock(editor, block);
            }}
          />
        </PopoverContent>
      </Popover>
    </FloatingMenu>
  );
}

/** `/` on an empty line: the blocks matching what follows, picked with arrows and Enter. */
function SlashMenu({ editor, frame }: { editor: Editor; frame: HTMLDivElement | null }) {
  const slash = useEditorState({ editor, selector: ({ editor: e }) => slashQueryOf(e) });
  const menu = useSlashMenu(editor, slash);
  if (!menu.open || !slash || !frame) return null;
  const line = editor.view.coordsAtPos(slash.from);
  const box = frame.getBoundingClientRect();
  return (
    <div
      className="article-pop absolute z-20 max-h-80 w-80 max-w-full overflow-auto p-1.5"
      style={{ top: line.bottom - box.top + 6, left: Math.max(0, line.left - box.left) }}
    >
      <BlockMenu blocks={menu.blocks} active={menu.active} onPick={menu.pick} />
    </div>
  );
}

/**
 * The text of a blog article, written as one flowing text with block helpers: the bar over
 * marked text, the „+“ at an empty line, `/` for a block. Not bound to Yjs — an article is saved
 * as a whole with its `rev` — so it keeps its own undo history.
 */
export default function ArticleBodyEditor({
  initial,
  onChange,
  onReady,
  onAssist,
  id,
  readOnly = false,
}: ArticleBodyEditorProps) {
  const [frame, setFrame] = useState<HTMLDivElement | null>(null);
  const editor = useEditor({
    editable: !readOnly,
    extensions,
    content: initial,
    editorProps: {
      attributes: { 'aria-label': 'Text des Artikels', ...(id ? { id } : {}) },
    },
    immediatelyRender: true,
    onUpdate: ({ editor: e }) => onChange(withoutEmptyPictures(e.getJSON() as ArticleDoc)),
  });
  useEffect(() => {
    // Without `false` Tiptap emits an update, and merely opening an article would save it.
    editor?.setEditable(!readOnly, false);
  }, [editor, readOnly]);
  useEffect(() => {
    onReady(editor);
    return () => onReady(null);
  }, [editor, onReady]);
  if (!editor) return null;
  return (
    <div ref={setFrame} className="article-body relative">
      <EditorContent editor={editor} />
      {!readOnly && (
        <>
          <SelectionBar editor={editor} onAssist={onAssist} />
          <EmptyLineAdd editor={editor} />
          <SlashMenu editor={editor} frame={frame} />
        </>
      )}
    </div>
  );
}
