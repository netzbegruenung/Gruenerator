/**
 * OfficeShareDialog needs the docs adapter context; the chat has none, so the
 * bridge lazy-loads this wrapper instead of the dialog itself.
 */

import { DocsProvider } from '@gruenerator/docs';
import { type ComponentProps } from 'react';

import { webAppDocsAdapter } from '../docs/docsAdapter';
import { OfficeShareDialog } from '../docs/OfficeShareDialog';

export function ChatOfficeShareDialog(props: ComponentProps<typeof OfficeShareDialog>) {
  return (
    <DocsProvider adapter={webAppDocsAdapter}>
      <OfficeShareDialog {...props} />
    </DocsProvider>
  );
}
