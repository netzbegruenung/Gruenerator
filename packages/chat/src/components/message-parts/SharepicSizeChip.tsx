import { useAuiState } from '@assistant-ui/react';
import {
  parseSharepicChatProps,
  sharepicSizeLabel,
  type SharepicSize,
} from '@gruenerator/contracts';
import { useAnnouncement } from '@gruenerator/ui';
import { Loader2 } from 'lucide-react';
import { useState } from 'react';

import { notifyError } from '../../lib/notify';
import { useChatConfigStore } from '../../stores/chatConfigStore';
import { useAgentStore } from '../../stores/chatStore';
import { useSharepicReviewStore } from '../../stores/sharepicReviewStore';
import { applyCreatorQuickEdit } from '../artifact-panel/applyCreatorQuickEdit';

import type { SharepicVariant } from '../../hooks/useChatGraphStream';

/**
 * The size people ask for by purpose: a post becomes a story and back. Named
 * by where it goes, because Instagram crops a post in a story without a word —
 * and the ratio alone tells no one that.
 */
const COUNTERPART: Record<SharepicSize, { size: SharepicSize; label: string }> = {
  '4:5': { size: '9:16', label: 'Als Story (9:16)' },
  '3:4': { size: '9:16', label: 'Als Story (9:16)' },
  '1:1': { size: '9:16', label: 'Als Story (9:16)' },
  '9:16': { size: '4:5', label: 'Als Beitrag (4:5)' },
};

/**
 * One chip under a chat creator sharepic that resizes it in place — the same
 * quick edit as „Größe ändern" in the panel, without a model turn. Like the
 * panel, it lets go of the canvas the chat minted: the canvas stays in the
 * Mediathek, the card follows the resized spec. Hidden while a turn runs,
 * because the variant is persisted only when the turn ends.
 */
export function SharepicSizeChip({ variant }: { variant: SharepicVariant }) {
  const hasHook = useChatConfigStore((s) => !!s.quickEditCreatorSharepic);
  const threadId = useAgentStore((s) => s.currentThreadId);
  const isRunning = useAuiState((s) => s.thread.isRunning);
  const reviewedProps = useSharepicReviewStore((s) => s.reviewed[variant.id]);
  const [busy, setBusy] = useState(false);
  const [announcement, setAnnouncement] = useState('');
  useAnnouncement(announcement);

  const props = reviewedProps ?? variant.initialProps;
  const spec = parseSharepicChatProps(props)?.creatorSpec ?? null;
  if (!hasHook || !threadId || !spec || isRunning) return null;

  const target = COUNTERPART[sharepicSizeLabel(spec.format)];
  const resize = async () => {
    if (busy) return;
    setBusy(true);
    setAnnouncement('');
    const outcome = await applyCreatorQuickEdit(threadId, variant.id, props, {
      size: target.size,
    });
    setBusy(false);
    if (outcome.ok) setAnnouncement(`Das Sharepic hat jetzt die Größe ${target.size}.`);
    else notifyError(outcome.error);
  };

  return (
    <button
      type="button"
      onClick={() => void resize()}
      aria-disabled={busy}
      aria-busy={busy}
      className="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1 text-sm text-foreground hover:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary aria-disabled:opacity-60"
    >
      {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />}
      {target.label}
    </button>
  );
}
