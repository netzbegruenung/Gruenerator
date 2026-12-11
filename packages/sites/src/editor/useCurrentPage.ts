import { type SitePage } from '@gruenerator/contracts';
import { useEffect } from 'react';

import { useDraft } from '../draft/SiteDraftContext';
import { useEditorStore } from '../stores/editorStore';

/** The page the editor shows: the chosen one, else (none chosen, or removed meanwhile) home. */
export function useCurrentPage(): SitePage {
  const pageId = useEditorStore((s) => s.pageId);
  return useDraft((d) => d.pages.find((page) => page.id === pageId) ?? d.pages[0]!);
}

/**
 * Keeps the chosen page valid: it falls back to home once the page is gone (removed by someone
 * else, or undone), and follows a selected block to the page it lives on (a publish issue or
 * the outline can point at a block elsewhere).
 */
export function useSyncCurrentPage(): void {
  const pageId = useEditorStore((s) => s.pageId);
  const blockId = useEditorStore((s) => s.selection?.blockId ?? null);
  const gone = useDraft((d) => pageId !== null && !d.pages.some((page) => page.id === pageId));
  const blockPageId = useDraft((d) =>
    blockId === null
      ? null
      : (d.pages.find((page) => page.blocks.some((block) => block.id === blockId))?.id ?? null)
  );
  const homeId = useDraft((d) => d.pages[0]?.id ?? null);
  const setPage = useEditorStore((s) => s.setPage);
  const followPage = useEditorStore((s) => s.followPage);

  useEffect(() => {
    if (gone) setPage(null);
  }, [gone, setPage]);

  useEffect(() => {
    if (blockPageId === null) return;
    const current = useEditorStore.getState().pageId;
    const shown = current ?? homeId;
    if (shown !== blockPageId) followPage(blockPageId === homeId ? null : blockPageId);
  }, [blockId, blockPageId, homeId, followPage]);
}
