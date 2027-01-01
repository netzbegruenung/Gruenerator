'use client';

import { useAuiState } from '@assistant-ui/react';
import { ChevronDown } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { useShallow } from 'zustand/shallow';

import { selectToolRunState, toolRunView, type GroupablePart } from '../../lib/toolRunGrouping';

import { ShimmerText } from './ShimmerText';

/**
 * Renders a contiguous run of tool-call cards. The default is document-order
 * passthrough (each card shows its persisted narration above it). Two
 * exceptions, decided by the shared, unit-tested `toolRunView`:
 *   - while streaming a run of ≥2 cards → a shimmer collector header above the
 *     live cards ("2 Suchen, 1 Dokument…");
 *   - a finished LONG run (≥4 cards) → a collapsed summary row, expandable to
 *     the full narration+card transcript (nothing is discarded).
 * Standalone cards (questions, approvals, sharepics) are never in a run — see
 * `chatPartGroupBy`.
 *
 * Rendered for the `group-tool` node of `MessagePrimitive.GroupedParts`
 * (AssistantMessage); `indices` are that run's part indices, always one
 * contiguous range. `children` is the already-rendered card stack.
 */
export function ToolCallGroup({
  indices,
  children,
}: {
  indices: readonly number[];
  children: ReactNode;
}) {
  const [isExpanded, setIsExpanded] = useState(false);

  const { toolNamesKey, sameParentRun, isStreaming } = useAuiState(
    useShallow((s) =>
      selectToolRunState(
        // Boundary cast: `parentId` is our own run-stamp (threadMessageConversion).
        (s.message?.parts ?? []) as ReadonlyArray<GroupablePart>,
        indices,
        s.message?.status?.type === 'running'
      )
    )
  );

  const view = useMemo(
    () => toolRunView({ toolNamesKey, sameParentRun, isStreaming }),
    [toolNamesKey, sameParentRun, isStreaming]
  );

  if (view.mode === 'passthrough') return <>{children}</>;

  if (view.mode === 'live-header') {
    // Streaming run: a calm shimmer header sits above the still-visible cards
    // (each with its own narration) — the cards are NOT hidden while running.
    return (
      <div className="my-1.5 text-sm">
        <div className="px-1 py-0.5">
          <ShimmerText className="font-medium">{view.headerLabel}</ShimmerText>
        </div>
        <div className="mt-1 space-y-1">{children}</div>
      </div>
    );
  }

  // Finished long run → collapsed summary row.
  return (
    <div className="my-1.5 text-sm">
      <button
        type="button"
        onClick={() => setIsExpanded((prev) => !prev)}
        className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-primary/5 px-2.5 py-1 transition-colors hover:bg-primary/10"
      >
        <span className="font-medium text-foreground">{view.summary}</span>
        <ChevronDown
          className={`h-3.5 w-3.5 text-foreground-muted transition-transform ${
            isExpanded ? 'rotate-180' : ''
          }`}
        />
      </button>
      {isExpanded && (
        <div className="mt-1.5 ml-2 space-y-1 border-l-2 border-primary/20 pl-3">{children}</div>
      )}
    </div>
  );
}
