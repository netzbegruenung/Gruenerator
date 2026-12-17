import { siteClaimExtensions, siteRichTextExtensions } from '@gruenerator/contracts/sites-richtext';
import { Collaboration } from '@tiptap/extension-collaboration';
import { ListKeymap } from '@tiptap/extension-list';
import { CharacterCount, Placeholder } from '@tiptap/extensions';
import { EditorContent, useEditor } from '@tiptap/react';

import { claimInputProps } from '../components/editor/common/claimInput';

import { type RichTextBinding } from './fieldBindings';

import type * as Y from 'yjs';

export interface InlineRichTextEditorProps {
  fragment: Y.XmlFragment;
  placeholder: string;
  maxLength: number;
  schema: RichTextBinding['schema'];
  /** The claim may take a second line (Enter starts it). */
  twoLines?: boolean;
}

/**
 * Rich text edited in place on the page, bound to the draft's Y.XmlFragment like the sidebar
 * editor. No chrome of its own: it inherits the page's typography inside the preview frame. The
 * hero claim keeps the panel editor's rules: one line, the highlight mark, pastes joined.
 */
export default function InlineRichTextEditor({
  fragment,
  placeholder,
  maxLength,
  schema,
  twoLines = false,
}: InlineRichTextEditorProps) {
  const claim = schema === 'claim';
  const editor = useEditor(
    {
      extensions: [
        ...(claim ? siteClaimExtensions : [...siteRichTextExtensions, ListKeymap]),
        Placeholder.configure({ placeholder }),
        CharacterCount.configure({ limit: maxLength }),
        Collaboration.configure({ fragment }),
      ],
      // Tiptap would inject its base CSS into the host document, not into the preview frame;
      // the frame carries the needed rules itself (SitePreviewFrame).
      injectCSS: false,
      editorProps: {
        attributes: { 'aria-label': placeholder, 'data-inline-edit': '' },
        ...(claim ? claimInputProps(twoLines) : {}),
      },
      immediatelyRender: true,
    },
    // A new limit (the claim over a portrait) needs a new CharacterCount.
    [fragment, claim, maxLength, twoLines]
  );
  if (!editor) return null;
  return <EditorContent editor={editor} />;
}
