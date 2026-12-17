import { Mark, mergeAttributes } from '@tiptap/core';
import { Document } from '@tiptap/extension-document';
import { Paragraph } from '@tiptap/extension-paragraph';
import { Text } from '@tiptap/extension-text';

/** The one mark of a hero claim: the word or phrase shown in the accent colour. */
export const ClaimHighlight = Mark.create({
  name: 'highlight',
  parseHTML: () => [{ tag: 'mark' }],
  renderHTML: ({ HTMLAttributes }) => ['mark', mergeAttributes(HTMLAttributes), 0],
});

/** One or two paragraphs (line 1 and line 2), never breaks or lists. */
const ClaimDocument = Document.extend({ content: 'paragraph{1,2}' });

/** Mirrors `siteClaimSchema` (schemas/siteClaim.ts). */
export const siteClaimExtensions = [ClaimDocument, Paragraph, Text, ClaimHighlight];
