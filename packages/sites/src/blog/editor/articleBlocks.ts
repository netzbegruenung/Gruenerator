/**
 * The blocks an article text offers, in one list: the slash menu, the „+“ at an empty line, the
 * library and „Umwandeln in“ all read it, so a new block is added here once. Every block is a
 * node of `articleRichTextExtensions`; nothing here invents a node the page cannot render.
 */
import { type Editor } from '@tiptap/react';
import { type IconType } from 'react-icons';
import { FiAlignLeft, FiImage, FiInfo, FiList, FiMinus } from 'react-icons/fi';
import { LuHeading2, LuHeading3, LuListOrdered } from 'react-icons/lu';
import { MdFormatQuote } from 'react-icons/md';

export type ArticleBlockId =
  | 'paragraph'
  | 'h2'
  | 'h3'
  | 'bulletList'
  | 'orderedList'
  | 'quote'
  | 'infoBox'
  | 'divider'
  | 'image';

export interface ArticleBlock {
  id: ArticleBlockId;
  name: string;
  hint: string;
  group: 'Text' | 'Medien';
  icon: IconType;
  /** Text blocks can be turned into each other („Umwandeln in“). */
  convertible: boolean;
  /** The top-level node is this block. */
  is: (node: { type: { name: string }; attrs: Record<string, unknown> }) => boolean;
  /** Turns the current (empty) line into this block, or adds it after the current block. */
  insert: (editor: Editor) => void;
  /** Turns the current text block into this one; only for `convertible`. */
  convert?: (editor: Editor) => void;
}

/** An empty picture: the node view asks for the image, and saving skips it until it has one. */
export const EMPTY_PICTURE = { type: 'image', attrs: { src: '', alt: '' } } as const;

const toParagraph = (editor: Editor) => editor.chain().focus().clearNodes().setParagraph().run();

export const ARTICLE_BLOCKS: readonly ArticleBlock[] = [
  {
    id: 'paragraph',
    name: 'Absatz',
    hint: 'Einfacher Text',
    group: 'Text',
    icon: FiAlignLeft,
    convertible: true,
    is: (node) => node.type.name === 'paragraph',
    insert: (editor) => toParagraph(editor),
    convert: toParagraph,
  },
  {
    id: 'h2',
    name: 'Überschrift',
    hint: 'Gliedert den Artikel',
    group: 'Text',
    icon: LuHeading2,
    convertible: true,
    is: (node) => node.type.name === 'heading' && node.attrs['level'] === 2,
    insert: (editor) => editor.chain().focus().clearNodes().setHeading({ level: 2 }).run(),
    convert: (editor) => editor.chain().focus().clearNodes().setHeading({ level: 2 }).run(),
  },
  {
    id: 'h3',
    name: 'Zwischentitel',
    hint: 'Unterteilt einen Abschnitt',
    group: 'Text',
    icon: LuHeading3,
    convertible: true,
    is: (node) => node.type.name === 'heading' && node.attrs['level'] === 3,
    insert: (editor) => editor.chain().focus().clearNodes().setHeading({ level: 3 }).run(),
    convert: (editor) => editor.chain().focus().clearNodes().setHeading({ level: 3 }).run(),
  },
  {
    id: 'bulletList',
    name: 'Liste',
    hint: 'Aufzählung mit Punkten',
    group: 'Text',
    icon: FiList,
    convertible: true,
    is: (node) => node.type.name === 'bulletList',
    insert: (editor) => editor.chain().focus().clearNodes().toggleBulletList().run(),
    convert: (editor) => editor.chain().focus().clearNodes().toggleBulletList().run(),
  },
  {
    id: 'orderedList',
    name: 'Nummerierte Liste',
    hint: 'Schritte der Reihe nach',
    group: 'Text',
    icon: LuListOrdered,
    convertible: true,
    is: (node) => node.type.name === 'orderedList',
    insert: (editor) => editor.chain().focus().clearNodes().toggleOrderedList().run(),
    convert: (editor) => editor.chain().focus().clearNodes().toggleOrderedList().run(),
  },
  {
    id: 'quote',
    name: 'Zitat',
    hint: 'Mit Name und Funktion',
    group: 'Text',
    icon: MdFormatQuote,
    convertible: true,
    is: (node) => node.type.name === 'blockquote',
    insert: (editor) => editor.chain().focus().clearNodes().toggleWrap('blockquote').run(),
    convert: (editor) => editor.chain().focus().clearNodes().toggleWrap('blockquote').run(),
  },
  {
    id: 'infoBox',
    name: 'Infobox',
    hint: 'Das Wichtigste auf einen Blick',
    group: 'Text',
    icon: FiInfo,
    convertible: true,
    is: (node) => node.type.name === 'infoBox',
    insert: (editor) => editor.chain().focus().clearNodes().toggleWrap('infoBox').run(),
    convert: (editor) => editor.chain().focus().clearNodes().toggleWrap('infoBox').run(),
  },
  {
    id: 'divider',
    name: 'Trenner',
    hint: 'Ruhepause im Text',
    group: 'Text',
    icon: FiMinus,
    convertible: false,
    is: (node) => node.type.name === 'horizontalRule',
    insert: (editor) => replaceLineWith(editor, { type: 'horizontalRule' }),
  },
  {
    id: 'image',
    name: 'Bild',
    hint: 'Hochladen oder aus der Mediathek',
    group: 'Medien',
    icon: FiImage,
    convertible: false,
    is: (node) => node.type.name === 'image',
    insert: (editor) => replaceLineWith(editor, EMPTY_PICTURE),
  },
];

export const articleBlock = (id: ArticleBlockId): ArticleBlock =>
  ARTICLE_BLOCKS.find((block) => block.id === id)!;

/** The block a top-level node is; a node outside the list reads as a paragraph. */
export function blockOf(node: { type: { name: string }; attrs: Record<string, unknown> }) {
  return ARTICLE_BLOCKS.find((block) => block.is(node)) ?? articleBlock('paragraph');
}

/**
 * Puts a block without text (divider, picture) where the cursor's line is: an empty line is
 * replaced, otherwise the block goes after the current one. An empty paragraph follows, so
 * writing can go on below it.
 */
function replaceLineWith(editor: Editor, node: { type: string; attrs?: object }) {
  const { $from } = editor.state.selection;
  const top = $from.depth > 0 ? $from.before(1) : $from.pos;
  const current = editor.state.doc.nodeAt(top);
  const empty = current?.type.name === 'paragraph' && current.content.size === 0;
  const at = empty ? top : top + (current?.nodeSize ?? 0);
  const chain = editor.chain().focus();
  if (empty) chain.deleteRange({ from: top, to: top + current.nodeSize });
  chain.insertContentAt(at, [node, { type: 'paragraph' }]).run();
}

/** Ready-made groups of blocks for the library. */
export const ARTICLE_TEMPLATES = [
  {
    name: 'Bild mit Zitat',
    icon: MdFormatQuote,
    content: [
      EMPTY_PICTURE,
      { type: 'blockquote', attrs: { cite: '' }, content: [{ type: 'paragraph' }] },
    ],
  },
  {
    name: 'Fragen und Antworten',
    icon: FiInfo,
    content: [
      {
        type: 'heading',
        attrs: { level: 2 },
        content: [{ type: 'text', text: 'Fragen und Antworten' }],
      },
      { type: 'heading', attrs: { level: 3 }, content: [{ type: 'text', text: 'Frage' }] },
      { type: 'paragraph' },
      { type: 'heading', attrs: { level: 3 }, content: [{ type: 'text', text: 'Frage' }] },
      { type: 'paragraph' },
    ],
  },
] as const;

/** Adds content after the current block (or at the end without a cursor in the text). */
export function insertAfterCurrent(editor: Editor, content: readonly object[]) {
  const { $from } = editor.state.selection;
  // The selection stays where it was while a button outside the text has the focus.
  const at = $from.depth > 0 ? $from.after(1) : editor.state.doc.content.size;
  editor
    .chain()
    .insertContentAt(at, content as object[])
    .focus(at + 1)
    .run();
}

/**
 * Adds a block from the library or the „+“: an empty line becomes the block; otherwise a new line
 * after the current block does.
 */
export function addBlock(editor: Editor, block: ArticleBlock) {
  const { $from } = editor.state.selection;
  const current = $from.depth > 0 ? $from.node(1) : null;
  const emptyLine = current?.type.name === 'paragraph' && current.content.size === 0;
  if (!emptyLine) {
    const at = current ? $from.after(1) : editor.state.doc.content.size;
    editor
      .chain()
      .insertContentAt(at, { type: 'paragraph' })
      .focus(at + 1)
      .run();
  }
  block.insert(editor);
}
