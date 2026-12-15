import {
  SITE_AI_EDIT_EVENT,
  siteBlocksOf,
  type SiteAiEditEventDetail,
  type SiteDraft,
} from '@gruenerator/contracts';
import { useEffect, useMemo, type ReactNode } from 'react';
import { FiX } from 'react-icons/fi';

import { useDraft, useDraftReader } from '../../draft/SiteDraftContext';
import { useSitesAssistant } from '../../SitesContext';
import { useEditorStore } from '../../stores/editorStore';
import { blockLabels } from '../sidebar/blockLabels';
import { revealBlock } from '../sidebar/revealBlock';

/**
 * KI-Seitenleiste: the host's chat around the editor (`SitesProvider.assistant`). Viewers get
 * none; without a host chat the editor renders as before.
 */
export function SiteAssistantProvider({
  siteId,
  role,
  children,
}: {
  siteId: string;
  role: 'admin' | 'editor' | 'viewer';
  children: ReactNode;
}) {
  const assistant = useSitesAssistant();
  const readDraft = useDraftReader();
  const getSelection = useMemo(
    () => () => {
      const { pageId, selection } = useEditorStore.getState();
      return {
        pageId: pageId ?? readDraft().pages[0]?.id ?? null,
        blockId: selection?.blockId ?? null,
        itemId: selection?.itemId ?? null,
      };
    },
    [readDraft]
  );
  if (!assistant || role === 'viewer') return <>{children}</>;
  const { Provider } = assistant;
  return (
    <Provider siteId={siteId} role={role} getSelection={getSelection}>
      <AiEditReveal siteId={siteId} />
      {children}
    </Provider>
  );
}

/** The „Chat“ tab: what a message refers to, then the thread. */
export function SiteAssistantTab() {
  const assistant = useSitesAssistant();
  const chatMessage = useEditorStore((s) => s.chatMessage);
  const clearChatMessage = useEditorStore((s) => s.clearChatMessage);
  if (!assistant) return null;
  const { Panel } = assistant;
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <SelectionChip />
      <div className="min-h-0 flex-1">
        <Panel initialMessage={chatMessage} onInitialMessageSent={clearChatMessage} />
      </div>
    </div>
  );
}

function SelectionChip() {
  const blockId = useEditorStore((s) => s.selection?.blockId ?? null);
  const select = useEditorStore((s) => s.select);
  // Same name as in „Seite ordnen“: the second quote on a page is „Zitat 2“.
  const label = useDraft((d) => {
    if (!blockId) return null;
    const page = d.pages.find((p) => p.blocks.some((b) => b.id === blockId));
    return page ? (blockLabels(page.blocks).get(blockId) ?? null) : null;
  });
  if (!label) return null;
  return (
    <div className="flex shrink-0 items-center gap-xs px-md pb-xs text-sm text-grey-600 dark:text-grey-400">
      <span>
        Bezieht sich auf:{' '}
        <strong className="font-semibold text-grey-800 dark:text-grey-100">{label}</strong>
      </span>
      <button
        type="button"
        onClick={() => select(null)}
        aria-label="Auswahl aufheben"
        title="Auswahl aufheben"
        className="rounded-sm p-[2px] hover:bg-grey-200 dark:hover:bg-grey-700"
      >
        <FiX aria-hidden="true" />
      </button>
    </div>
  );
}

/** The first block a changed id stands for: the block itself, or the block holding a card. */
export function blockForChange(draft: SiteDraft, ids: readonly string[]): string | null {
  const blocks = siteBlocksOf(draft.pages);
  for (const id of ids) {
    for (const block of blocks) {
      if (block.id === id) return block.id;
      const items = (block as { items?: readonly { id?: string }[] }).items;
      if (items?.some((item) => item.id === id)) return block.id;
    }
  }
  return null;
}

/**
 * A live AI step on this Website: select and scroll to the first block it changed, so the
 * person sees it. The block may reach this client a moment after the answer, hence the retries.
 */
function AiEditReveal({ siteId }: { siteId: string }) {
  const readDraft = useDraftReader();
  useEffect(() => {
    const timers: number[] = [];
    const onEdit = (event: Event) => {
      const detail = (event as CustomEvent<SiteAiEditEventDetail>).detail;
      if (detail?.siteId !== siteId || detail.changed.length === 0) return;
      const attempt = (delays: number[]) => {
        const blockId = blockForChange(readDraft(), detail.changed);
        if (blockId) {
          useEditorStore.getState().select({ blockId, itemId: null, path: null });
          revealBlock(blockId);
          return;
        }
        const [next, ...rest] = delays;
        if (next !== undefined) timers.push(window.setTimeout(() => attempt(rest), next));
      };
      attempt([250, 1000]);
    };
    window.addEventListener(SITE_AI_EDIT_EVENT, onEdit);
    return () => {
      window.removeEventListener(SITE_AI_EDIT_EVENT, onEdit);
      for (const timer of timers) window.clearTimeout(timer);
    };
  }, [siteId, readDraft]);
  return null;
}
