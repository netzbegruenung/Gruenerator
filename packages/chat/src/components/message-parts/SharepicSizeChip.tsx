import {
  parseSharepicChatProps,
  sharepicSizeLabel,
  type SharepicSize,
} from '@gruenerator/contracts';
import { Loader2 } from 'lucide-react';
import { useState } from 'react';

import { notifyError } from '../../lib/notify';
import { useChatConfigStore } from '../../stores/chatConfigStore';
import { useAgentStore } from '../../stores/chatStore';
import { useSharepicLiveStore } from '../../stores/sharepicLiveStore';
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
 * quick edit as „Größe ändern" in the panel, without a model turn. Every chat
 * sharepic is minted as a canvas right away (version 1, „Aus dem Chat
 * erstellt"); only one edited past that stays without the chip, because the
 * resize lets go of the canvas and the card would no longer show those edits.
 */
export function SharepicSizeChip({ variant }: { variant: SharepicVariant }) {
  const hasHook = useChatConfigStore((s) => !!s.quickEditCreatorSharepic);
  const threadId = useAgentStore((s) => s.currentThreadId);
  const reviewedProps = useSharepicReviewStore((s) => s.reviewed[variant.id]);
  const headVersion = useSharepicLiveStore((s) => s.entries[variant.id]?.version ?? null);
  const [busy, setBusy] = useState(false);

  const props = reviewedProps ?? variant.initialProps;
  const spec = parseSharepicChatProps(props)?.creatorSpec ?? null;
  const editedInEditor = headVersion != null && headVersion > 1;
  if (!hasHook || !threadId || !spec || editedInEditor) return null;

  const target = COUNTERPART[sharepicSizeLabel(spec.format)];
  const resize = async () => {
    setBusy(true);
    const outcome = await applyCreatorQuickEdit(threadId, variant.id, props, {
      size: target.size,
    });
    setBusy(false);
    if (!outcome.ok) notifyError(outcome.error);
  };

  return (
    <button
      type="button"
      onClick={() => void resize()}
      disabled={busy}
      aria-busy={busy}
      className="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1 text-sm text-foreground hover:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-60"
    >
      {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />}
      {target.label}
    </button>
  );
}
