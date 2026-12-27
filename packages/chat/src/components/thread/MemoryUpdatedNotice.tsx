import { useChatConfigStore } from '../../stores/chatConfigStore';
import { useMemoryUpdateStore } from '../../stores/memoryUpdateStore';

/** „Gedächtnis aktualisiert" under an answer: says that something was kept, not
 *  what — the entries are in Einstellungen → Erinnerungen. */
export function MemoryUpdatedNotice({
  persisted,
  messageId,
}: {
  persisted: boolean;
  messageId: string | null;
}) {
  const live = useMemoryUpdateStore((s) => messageId !== null && s.messageIds.has(messageId));
  const onOpen = useChatConfigStore((s) => s.onOpenMemorySettings);
  if (!persisted && !live) return null;

  const label = 'Gedächtnis aktualisiert';
  return (
    <p className="mt-1 text-xs text-foreground-muted">
      {onOpen ? (
        <button
          type="button"
          onClick={onOpen}
          className="min-h-6 cursor-pointer underline underline-offset-2 hover:text-foreground"
        >
          {label}
        </button>
      ) : (
        label
      )}
    </p>
  );
}
