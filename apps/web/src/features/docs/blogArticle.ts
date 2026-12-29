/** What the docs editor itself does for a document that is a blog article. */
import { useCallback, useEffect, useRef } from 'react';

import { waitUntilSent } from './waitUntilSent';

import type { FlushResult } from '@gruenerator/sites/blog/usePostOfDocument';

export function isDocumentOwner(
  document:
    | { created_by?: string; permissions?: Record<string, { level: string } | undefined> | null }
    | null
    | undefined,
  userId: string | null
): boolean {
  if (!document || !userId) return false;
  return document.created_by === userId || document.permissions?.[userId]?.level === 'owner';
}

/**
 * `?bereich=blog` (links from the blog overview) opens the panel once the article is known. Not
 * on a `narrow` window: there the panel covers the text the person came to write.
 */
export function useOpenBlogPanel(
  documentId: string | undefined,
  bereich: string | null,
  hasArticle: boolean,
  open: () => void,
  narrow = false
): void {
  const openedFor = useRef<string | null>(null);
  const wanted = bereich === 'blog' && hasArticle;
  useEffect(() => {
    if (!wanted || !documentId || openedFor.current === documentId) return;
    openedFor.current = documentId;
    if (!narrow) open();
  }, [wanted, documentId, open, narrow]);
}

/** Publishing and the preview wait for the rename and the last keystrokes. */
export function useArticleFlush() {
  const rename = useRef<Promise<boolean>>(Promise.resolve(true));

  const trackRename = useCallback((renamed: Promise<boolean>) => {
    rename.current = renamed;
  }, []);

  const flush = useCallback(
    async (
      provider: Parameters<typeof waitUntilSent>[0],
      isConnected: boolean
    ): Promise<FlushResult> => {
      const pending = rename.current;
      const renamed = await pending;
      // A failure is said once; the title on screen is the stored one again.
      if (rename.current === pending) rename.current = Promise.resolve(true);
      if (!renamed) return 'rename-failed';
      return (await waitUntilSent(provider, isConnected)) ? 'ok' : 'offline';
    },
    []
  );

  return { trackRename, flush };
}
