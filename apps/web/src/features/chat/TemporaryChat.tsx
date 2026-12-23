import {
  composerActiveChipClass,
  composerActiveChipIconClass,
  isThreadTemporary,
  markThreadKept,
  requestThreadListReload,
  subscribeThreadTags,
  useAgentStore,
} from '@gruenerator/chat';
import { ApiError, getContractsClient } from '@gruenerator/shared/api';
import { useMutation } from '@tanstack/react-query';
import { useSyncExternalStore } from 'react';
import { HiOutlineEyeOff } from 'react-icons/hi';
import { toast } from 'sonner';

import { cn } from '@/utils/cn';

export const TEMPORARY_CHAT_BANNER_TEXT =
  'Temporärer Chat · nicht im Verlauf, ohne Gedächtnis, wird nach 24 Stunden gelöscht';

/** The open chat when the server has it as temporary, null otherwise. */
function useTemporaryThreadId(): string | null {
  const currentThreadId = useAgentStore((s) => s.currentThreadId);
  return useSyncExternalStore(subscribeThreadTags, () =>
    currentThreadId !== null && isThreadTemporary(currentThreadId) ? currentThreadId : null
  );
}

/**
 * Whether the open chat is a „Temporärer Chat": the draft flag before the
 * first send, the server's `temporary` flag afterwards — so the banner is
 * still there after a reload (the one-thread lookup fills the cache).
 */
export function useIsTemporaryChat(): boolean {
  const draft = useAgentStore((s) => s.temporaryDraft);
  const temporaryThreadId = useTemporaryThreadId();
  return draft || temporaryThreadId !== null;
}

/** „Chat behalten": the open temporary chat becomes a regular one. */
function KeepChatButton({ threadId }: { threadId: string }) {
  const keep = useMutation({
    mutationFn: async () => {
      const res = await getContractsClient().threads.keep({ params: { threadId } });
      if (res.status !== 200) throw new ApiError(res.status, `HTTP ${res.status}`);
    },
    onSuccess: () => {
      markThreadKept(threadId);
      requestThreadListReload();
      toast.success('Chat behalten. Du findest ihn jetzt in deinem Verlauf.');
    },
    onError: (error) => {
      toast.error(
        error instanceof ApiError && error.status === 404
          ? 'Dieser temporäre Chat wurde bereits gelöscht.'
          : 'Der Chat konnte nicht behalten werden. Bitte versuche es erneut.'
      );
    },
  });
  return (
    <button
      type="button"
      onClick={() => keep.mutate()}
      disabled={keep.isPending}
      className="shrink-0 rounded-lg px-2 py-1 font-medium text-foreground underline underline-offset-2 transition-colors hover:bg-primary/10 disabled:opacity-60"
    >
      Chat behalten
    </button>
  );
}

export function TemporaryChatBanner({ className }: { className?: string }) {
  const temporary = useIsTemporaryChat();
  const threadId = useTemporaryThreadId();
  if (!temporary) return null;
  return (
    <div
      className={cn(
        'mx-auto flex w-full max-w-[720px] flex-wrap items-center justify-center gap-x-2 gap-y-1 px-4 py-2 text-center text-sm text-foreground',
        className
      )}
    >
      <p role="status" className="flex items-center gap-2">
        <HiOutlineEyeOff aria-hidden className="size-4 shrink-0" />
        <span>{TEMPORARY_CHAT_BANNER_TEXT}</span>
      </p>
      {threadId !== null && <KeepChatButton threadId={threadId} />}
    </div>
  );
}

/**
 * Empty-chat toggle: the next send starts a „Temporärer Chat". Sits beside the
 * project picker under the composer and looks like it: muted when off, the
 * composer's active chip when on.
 */
export function TemporaryChatToggle() {
  const draft = useAgentStore((s) => s.temporaryDraft);
  return (
    <button
      type="button"
      aria-pressed={draft}
      onClick={() => useAgentStore.getState().setTemporaryDraft(!draft)}
      className={
        draft
          ? composerActiveChipClass()
          : 'inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm text-foreground-muted transition-colors hover:bg-grey-100 hover:text-foreground dark:hover:bg-grey-800'
      }
    >
      <HiOutlineEyeOff aria-hidden className={draft ? composerActiveChipIconClass : 'size-4'} />
      Temporärer Chat
    </button>
  );
}
