import {
  composerActiveChipClass,
  composerActiveChipIconClass,
  isThreadTemporary,
  subscribeThreadTags,
  useAgentStore,
} from '@gruenerator/chat';
import { useSyncExternalStore } from 'react';
import { HiOutlineEyeOff } from 'react-icons/hi';

import { cn } from '@/utils/cn';

export const TEMPORARY_CHAT_BANNER_TEXT =
  'Temporärer Chat · nicht im Verlauf, ohne Gedächtnis, wird nach 24 Stunden gelöscht';

/**
 * Whether the open chat is a „Temporärer Chat": the draft flag before the
 * first send, the server's `temporary` flag afterwards — so the banner is
 * still there after a reload (the one-thread lookup fills the cache).
 */
export function useIsTemporaryChat(): boolean {
  const currentThreadId = useAgentStore((s) => s.currentThreadId);
  const draft = useAgentStore((s) => s.temporaryDraft);
  const temporaryThread = useSyncExternalStore(
    subscribeThreadTags,
    () => currentThreadId !== null && isThreadTemporary(currentThreadId)
  );
  return draft || temporaryThread;
}

export function TemporaryChatBanner({ className }: { className?: string }) {
  const temporary = useIsTemporaryChat();
  if (!temporary) return null;
  return (
    <p
      role="status"
      className={cn(
        'mx-auto flex w-full max-w-[720px] items-center justify-center gap-2 px-4 py-2 text-center text-sm text-foreground',
        className
      )}
    >
      <HiOutlineEyeOff aria-hidden className="size-4 shrink-0" />
      <span>{TEMPORARY_CHAT_BANNER_TEXT}</span>
    </p>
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
