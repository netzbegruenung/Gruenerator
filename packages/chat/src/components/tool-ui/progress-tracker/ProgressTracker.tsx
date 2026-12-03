'use client';

import { announce } from '@gruenerator/ui';
import { X } from 'lucide-react';
import { memo, useEffect, useRef } from 'react';

import { usePacedLabel } from '../../../hooks/usePacedLabel';
import { selectStatusLabel } from '../../../lib/statusLineView';
import { ShimmerText } from '../../message-parts/ShimmerText';

import type { ProgressStep } from '../../../hooks/useChatGraphStream';

interface ProgressTrackerComponentProps {
  steps: ProgressStep[];
  totalTimeMs?: number;
  /** Live split-gather narration awaiting a tool card. When present its latest
   *  sentence is shown (paced) instead of the static step label, so the running
   *  status line reads like ChatGPT's between-tool prose. */
  pendingNarration?: string[];
  /** The running retrieval step ("Websuche „Klimageld""). Retrieval draws no
   *  card of its own, so this line is where it gets reported — more concrete
   *  than the stage word, less specific than planner narration. */
  toolStatus?: string;
}

export const ProgressTracker = memo(function ProgressTracker({
  steps,
  pendingNarration,
  toolStatus,
}: ProgressTrackerComponentProps) {
  // Precedence (failed step → planner prose → retrieval step → stage word) lives
  // in `selectStatusLabel`, shared with mobile's ChatProgressIndicator. Paced so
  // a burst stays readable rather than flashing by; the hook runs unconditionally
  // (before any early return).
  const status = selectStatusLabel({ steps, pendingNarration, toolStatus });
  const pacedLabel = usePacedLabel(status?.label ?? '');
  const failedLabel = status?.failed ? status.label : '';

  // The shimmer line is visual only; screen readers hear each paced stage once
  // (polite) and a failed step right away (assertive). Paced, not raw, so a
  // burst of narration doesn't queue up a backlog of stale sentences.
  useEffect(() => {
    if (failedLabel) announce(failedLabel, 'assertive');
  }, [failedLabel]);
  // Each paced label is spoken at most once: the paced value lags the live one,
  // so a failure clearing inside that window must not replay a stale stage.
  const lastSpoken = useRef('');
  useEffect(() => {
    if (!pacedLabel || pacedLabel === lastSpoken.current) return;
    lastSpoken.current = pacedLabel;
    if (!failedLabel) announce(pacedLabel);
  }, [pacedLabel, failedLabel]);

  if (steps.length === 0 || !status) return null;

  if (status.failed) {
    return (
      <div className="flex items-center gap-2 rounded-lg bg-error-bg px-3 py-1.5 text-xs text-error">
        <X className="h-3.5 w-3.5" />
        <span className="font-medium">{status.label}</span>
      </div>
    );
  }

  return (
    <div className="px-3 py-1.5 text-sm">
      {/* key on the paced value → each swap replays the 0.2s crossfade. */}
      <span key={pacedLabel} className="status-line-swap inline-block">
        <ShimmerText>{pacedLabel}</ShimmerText>
      </span>
    </div>
  );
});
