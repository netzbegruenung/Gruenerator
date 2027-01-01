'use client';

import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@gruenerator/ui';
import { Archive, ChevronDown } from 'lucide-react';

import { useAgentStore } from '../../stores/chatStore';
import { MarkdownContent } from '../MarkdownContent';

/** The summariser may copy source markers like "[1]" from earlier answers.
 *  There are no sources here, so they would render as empty citation badges. */
const SOURCE_MARKERS = /[ \t]*\[\d{1,3}(?:\s*,\s*\d{1,3})*\]/g;

/**
 * Disclosure shown when the current thread's older messages have been
 * summarized (see compactionService on the backend). Reads the summary already
 * loaded into the store by loadCompactionState; renders nothing without one.
 */
export function CompactionIndicator() {
  const summary = useAgentStore((s) => s.compactionState.summary);
  const threadId = useAgentStore((s) => s.currentThreadId);
  if (!summary) return null;

  return (
    // Keyed by thread so the panel is closed again after switching chats.
    <Collapsible key={threadId} className="flex w-full min-w-0 flex-col items-center gap-2">
      <CollapsibleTrigger className="group/compaction flex items-center gap-1.5 rounded-full border border-border/60 bg-secondary-50 px-3 py-1 text-xs text-foreground-muted transition-colors hover:text-foreground kbd:focus-visible:ring-2 kbd:focus-visible:ring-ring pointer-coarse:min-h-11 dark:bg-secondary-800/40">
        <Archive className="h-3 w-3 shrink-0" aria-hidden="true" />
        Älterer Verlauf zusammengefasst
        <ChevronDown
          className="h-3 w-3 shrink-0 transition-transform group-data-[state=open]/compaction:rotate-180 motion-reduce:transition-none"
          aria-hidden="true"
        />
      </CollapsibleTrigger>
      <CollapsibleContent className="w-full max-w-[36rem] rounded-lg border border-border/60 bg-secondary-50 text-sm text-foreground dark:bg-secondary-800/40">
        <p className="m-0 border-b border-border/60 px-3 py-2 text-xs text-foreground-muted">
          Deine Nachrichten sind weiterhin alle da, nur das Modell liest von den älteren diese
          Kurzfassung.
        </p>
        <div
          role="region"
          aria-label="Zusammenfassung des älteren Verlaufs"
          // Keyboard users need focus on the box to scroll it (axe: scrollable-region-focusable).
          // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
          tabIndex={0}
          className="max-h-[40vh] overflow-y-auto rounded-b-lg px-3 py-2 break-words scrollbar-thin kbd:focus-visible:ring-2 kbd:focus-visible:ring-ring kbd:focus-visible:ring-inset"
        >
          <MarkdownContent content={summary.replace(SOURCE_MARKERS, '')} />
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}
