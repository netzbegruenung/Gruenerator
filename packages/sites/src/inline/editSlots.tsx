import { type SiteEditSlots } from '@gruenerator/sites-design';
import { lazy, Suspense, useMemo } from 'react';

import { useDraft, useSiteYdoc } from '../draft/SiteDraftContext';
import { BlockPlus } from '../editor/canvas/BlockPlus';

import { blockTypeForPath, richTextBinding } from './fieldBindings';
import { HiddenBlockRow } from './HiddenBlockRow';
import { InlineText } from './InlineText';

// Tiptap + ProseMirror load in their own chunk, only when the page is edited.
const InlineRichTextEditor = lazy(() => import('./InlineRichTextEditor'));

function InlineRichText({
  path,
  placeholder,
  maxLength,
}: {
  path: string;
  placeholder: string;
  maxLength?: number;
}) {
  const blockType = useDraft((d) => blockTypeForPath(path, d));
  const binding = useMemo(() => richTextBinding(path, blockType), [path, blockType]);
  const ydoc = useSiteYdoc();
  const fragment = useDraft((d) => binding?.fragment(ydoc, d) ?? null);
  if (!binding || !fragment) return null;
  return (
    <Suspense fallback={null}>
      <InlineRichTextEditor
        fragment={fragment}
        placeholder={placeholder}
        maxLength={Math.min(binding.maxLength, maxLength ?? binding.maxLength)}
        schema={binding.schema}
      />
    </Suspense>
  );
}

/** The editor's widgets for `SiteBody`: every text field of the page becomes editable in place. */
export const SITE_EDIT_SLOTS: SiteEditSlots = {
  text: (field, placeholder) => <InlineText path={field} placeholder={placeholder} />,
  richText: (field, placeholder, maxLength) => (
    <InlineRichText path={field} placeholder={placeholder} maxLength={maxLength} />
  ),
  hiddenBlock: (blockId, titleId, reason) => (
    <HiddenBlockRow blockId={blockId} titleId={titleId} reason={reason} />
  ),
  afterBlock: (blockId) => <BlockPlus blockId={blockId} />,
};
