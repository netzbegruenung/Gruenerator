import { useAnnouncement } from '@gruenerator/ui';

interface ChatEditReviewBarProps {
  count: number;
  /** null when the batch's undo steps are unknown: only „Behalten“ is offered. */
  onUndo: (() => void) | null;
  onKeep: () => void;
}

export function ChatEditReviewBar({ count, onUndo, onKeep }: ChatEditReviewBarProps) {
  useAnnouncement(`${count} Änderung${count === 1 ? '' : 'en'} aus dem Chat`, 'polite');
  return (
    <div className="absolute bottom-3 left-1/2 z-20 flex -translate-x-1/2 items-center gap-sm rounded-lg border border-grey-200 bg-white px-md py-xs text-sm shadow-md dark:border-grey-700 dark:bg-grey-800">
      <span>
        {count} Änderung{count === 1 ? '' : 'en'} aus dem Chat
      </span>
      {onUndo ? (
        <button
          type="button"
          onClick={onUndo}
          className="rounded-md px-sm py-xs font-medium hover:bg-grey-100 dark:hover:bg-grey-700"
        >
          Rückgängig
        </button>
      ) : null}
      <button
        type="button"
        onClick={onKeep}
        className="rounded-md bg-primary-600 px-sm py-xs font-medium text-white hover:bg-primary-700"
      >
        Behalten
      </button>
    </div>
  );
}
