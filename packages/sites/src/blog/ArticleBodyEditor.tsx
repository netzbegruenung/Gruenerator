import { type ArticleDoc, SITE_POST_BODY_MAX } from '@gruenerator/contracts';
import { articleRichTextExtensions } from '@gruenerator/contracts/sites-richtext';
import { useMediaPicker, type MediaItem } from '@gruenerator/shared/media-library';
import { ListKeymap } from '@tiptap/extension-list';
import { CharacterCount, Placeholder, UndoRedo } from '@tiptap/extensions';
import { EditorContent, useEditor, useEditorState, type Editor } from '@tiptap/react';
import { useEffect } from 'react';
import { FiImage } from 'react-icons/fi';
import { MdFormatQuote } from 'react-icons/md';

import {
  CharCounter,
  RichTextToolbar,
  ToolbarButton,
} from '../components/editor/common/RichTextEditor';

import '../styles/components/rich-text-editor.css';

export interface ArticleBodyEditorProps {
  /** The text when the editor mounts; later changes come from the editor itself. */
  initial: ArticleDoc;
  onChange: (doc: ArticleDoc) => void;
  id?: string;
  readOnly?: boolean;
}

/** Asks for a picture from the Mediathek and its description, then inserts it on its own line. */
function useInsertImage(editor: Editor) {
  const { openImagePicker } = useMediaPicker();
  return () =>
    openImagePicker((items: MediaItem[]) => {
      const item = items[0];
      if (!item) return;
      const alt = window.prompt('Was zeigt das Bild? (für Menschen, die es nicht sehen)', '');
      if (alt === null) return;
      const src = item.mediaUrl || `/api/share/${item.shareToken}/preview`;
      editor.chain().focus().setImage({ src, alt: alt.trim() }).run();
    });
}

function ArticleToolbar({ editor }: { editor: Editor }) {
  const state = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      h2: e.isActive('heading', { level: 2 }),
      h3: e.isActive('heading', { level: 3 }),
      quote: e.isActive('blockquote'),
    }),
  });
  const insertImage = useInsertImage(editor);
  const heading = (level: 2 | 3) => (
    <ToolbarButton
      onClick={() => editor.chain().focus().toggleHeading({ level }).run()}
      isActive={level === 2 ? state.h2 : state.h3}
      label={level === 2 ? 'Überschrift' : 'Zwischenüberschrift'}
    >
      <span className="text-xs font-bold">{`Ü${level}`}</span>
    </ToolbarButton>
  );
  return (
    <RichTextToolbar
      editor={editor}
      leading={
        <>
          {heading(2)}
          {heading(3)}
        </>
      }
      trailing={
        <>
          <ToolbarButton
            onClick={() => editor.chain().focus().toggleWrap('blockquote').run()}
            isActive={state.quote}
            label="Zitat"
          >
            <MdFormatQuote />
          </ToolbarButton>
          <ToolbarButton onClick={insertImage} isActive={false} label="Bild einfügen">
            <FiImage />
          </ToolbarButton>
        </>
      }
    />
  );
}

/**
 * The text of a blog article: the site's rich text plus quote and picture. Not bound to Yjs — an
 * article is saved as a whole with its `rev` — so it keeps its own undo history.
 */
export default function ArticleBodyEditor({
  initial,
  onChange,
  id,
  readOnly = false,
}: ArticleBodyEditorProps) {
  const editor = useEditor({
    editable: !readOnly,
    extensions: [
      ...articleRichTextExtensions,
      ListKeymap,
      UndoRedo,
      Placeholder.configure({ placeholder: 'Schreib deinen Artikel …' }),
      CharacterCount.configure({ limit: SITE_POST_BODY_MAX }),
    ],
    content: initial,
    editorProps: { attributes: { 'aria-label': 'Text des Artikels', ...(id ? { id } : {}) } },
    immediatelyRender: true,
    onUpdate: ({ editor: e }) => onChange(e.getJSON() as ArticleDoc),
  });
  useEffect(() => {
    // Without `false` Tiptap emits an update, and merely opening an article would save it.
    editor?.setEditable(!readOnly, false);
  }, [editor, readOnly]);
  if (!editor) return null;
  return (
    <div className="rich-text-editor article-body-editor overflow-hidden rounded-md border border-grey-300 bg-background-pure focus-within:border-primary-500 focus-within:ring-[3px] focus-within:ring-primary-500/15 dark:border-grey-700">
      {!readOnly && (
        <div className="sticky top-0 z-10 bg-background-pure">
          <ArticleToolbar editor={editor} />
        </div>
      )}
      <EditorContent
        editor={editor}
        style={{ '--rte-min-height': '24rem' } as React.CSSProperties}
      />
      <CharCounter editor={editor} maxLength={SITE_POST_BODY_MAX} />
    </div>
  );
}
