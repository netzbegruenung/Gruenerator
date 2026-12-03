import { memo } from 'react';

import { MemoryNoteResult } from './MemoryNoteResult';

import type { MemoryChange } from '@gruenerator/contracts';

export interface MemoryChangesChipProps {
  /** What „Von selbst merken" wrote in this turn (`memory_changes` /
   *  `memoryChanges` on the message). */
  changes: readonly MemoryChange[];
  /** „Erinnerungen verwalten" — the host's memory settings. Hidden when unset. */
  onManageMemories?: () => void;
}

/**
 * The automatic memory review's trace under an answer: one „Gemerkt: …" line
 * per added entry („Angepasst: …" for one it reworded), each with „Vergessen" (the same action as the memory tool card),
 * and a link to the settings. Nothing is written without this showing.
 */
export const MemoryChangesChip = memo(function MemoryChangesChip({
  changes,
  onManageMemories,
}: MemoryChangesChipProps) {
  if (changes.length === 0) return null;
  return (
    <section
      aria-label="Von selbst gemerkt"
      className="mt-xs space-y-1 rounded-md border border-border px-2 py-1.5"
    >
      {changes.map((change) => (
        <MemoryNoteResult
          key={change.id}
          text={`${change.action === 'replaced' ? 'Angepasst' : 'Gemerkt'}: ${change.text}`}
          memoryId={change.id}
        />
      ))}
      {onManageMemories && (
        <button
          type="button"
          onClick={onManageMemories}
          className="text-xs font-medium text-foreground-muted underline-offset-2 hover:text-foreground hover:underline"
        >
          Erinnerungen verwalten
        </button>
      )}
    </section>
  );
});
