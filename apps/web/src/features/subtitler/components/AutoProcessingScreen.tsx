import { type JobErrorCode, type SubtitleSegment } from '@gruenerator/contracts';
import { getContractsClient } from '@gruenerator/shared/api';
import { ProcessingState, announce } from '@gruenerator/ui';
import { motion, AnimatePresence } from 'motion/react';
import { useState, useEffect, useRef, useCallback } from 'react';
import { MdCheck, MdError } from 'react-icons/md';

import JobErrorNotice from '../../../components/common/JobErrorNotice';
import { useDesktopNotify } from '../../../utils/desktopNotification';

import type React from 'react';

const POLL_INTERVAL = 2000;
const POLL_INTERVAL_EXTENDED = 5000;
const EXTENDED_POLL_THRESHOLD = 30000;

function mapBackendStage(backendStage: number): number {
  if (backendStage <= 3) return 0;
  return 1;
}

export interface AutoProcessingResult {
  outputPath: string;
  duration: number;
  uploadId: string;
  projectId: string | null;
  segments: SubtitleSegment[] | null;
  subtitles: string | null;
  notice: string | null;
}

interface AutoProcessingScreenProps {
  uploadId: string;
  onComplete: (result: AutoProcessingResult) => void;
  onError?: (error: string) => void;
}

const AutoProcessingScreen: React.FC<AutoProcessingScreenProps> = ({
  uploadId,
  onComplete,
  onError,
}) => {
  const [status, setStatus] = useState<'processing' | 'complete' | 'error'>('processing');
  const [activeStepIndex, setActiveStepIndex] = useState(0);
  const [overallProgress, setOverallProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<JobErrorCode | null>(null);
  const [errorId, setErrorId] = useState<string | null>(null);
  const [retryable, setRetryable] = useState<boolean | null>(null);

  const notifyDesktop = useDesktopNotify();
  const pollingRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const startTimeRef = useRef<number>(Date.now());

  const pollProgress = useCallback(async () => {
    if (!uploadId) return;

    try {
      const res = await getContractsClient().subtitler.getAutoProgress({ params: { uploadId } });
      if (res.status !== 200) {
        // 404 = auto job not yet in Redis; keep polling quietly.
        if (res.status !== 404) {
          console.error('[AutoProcessingScreen] Poll error status:', res.status);
        }
        return;
      }
      const data = res.body;

      if (data.status === 'complete') {
        setStatus('complete');
        setActiveStepIndex(1);
        setOverallProgress(100);

        if (pollingRef.current) {
          clearTimeout(pollingRef.current);
          pollingRef.current = null;
        }

        notifyDesktop('reel');
        onComplete({
          outputPath: data.outputPath ?? '',
          duration: data.duration ?? 0,
          uploadId,
          projectId: data.projectId ?? null,
          segments: data.segments ?? null,
          subtitles: data.subtitles ?? null,
          notice: data.notice ?? null,
        });
        return;
      }

      if (data.status === 'error') {
        setStatus('error');
        setError(data.error ?? 'Die Verarbeitung ist fehlgeschlagen.');
        setErrorCode(data.errorCode ?? null);
        setErrorId(data.errorId ?? null);
        setRetryable(data.retryable ?? null);

        if (pollingRef.current) {
          clearTimeout(pollingRef.current);
          pollingRef.current = null;
        }

        if (onError) {
          onError(data.error ?? '');
        }
        return;
      }

      if (data.stage) setActiveStepIndex(mapBackendStage(data.stage));
      if (data.overallProgress != null) setOverallProgress(data.overallProgress);
    } catch (err: unknown) {
      const axiosErr = err as { response?: { status?: number } };
      if (axiosErr?.response?.status !== 404) {
        console.error('[AutoProcessingScreen] Poll error:', err);
      }
    }
  }, [uploadId, onComplete, onError, notifyDesktop]);

  useEffect(() => {
    if (!uploadId) return;

    startTimeRef.current = Date.now();
    let cancelled = false;

    function scheduleNextPoll(): void {
      if (cancelled) return;
      const elapsed = Date.now() - startTimeRef.current;
      const interval = elapsed > EXTENDED_POLL_THRESHOLD ? POLL_INTERVAL_EXTENDED : POLL_INTERVAL;
      pollingRef.current = setTimeout(async () => {
        if (cancelled) return;
        await pollProgress();
        scheduleNextPoll();
      }, interval);
    }

    // eslint-disable-next-line react-hooks/set-state-in-effect -- setState runs inside the async poll callback (post-mount, network-driven), not synchronously during render
    void pollProgress().then(() => scheduleNextPoll());

    return () => {
      cancelled = true;
      if (pollingRef.current) {
        clearTimeout(pollingRef.current);
        pollingRef.current = null;
      }
    };
  }, [uploadId, pollProgress]);

  const label =
    activeStepIndex === 0
      ? 'Untertitel werden generiert...'
      : status === 'complete'
        ? ''
        : 'Wird fertiggestellt...';

  // Start, stage change and completion — not the progress percentage, which ticks.
  const spoken = status === 'error' ? '' : status === 'complete' ? 'Fertig!' : label;
  useEffect(() => {
    announce(spoken, 'polite');
  }, [spoken]);

  if (status === 'error') {
    return (
      <div className="flex flex-col items-center gap-md py-xl">
        <motion.div
          className="flex size-16 items-center justify-center rounded-full bg-red-100 text-3xl text-red-600 dark:bg-red-900/30"
          initial={{ scale: 0 }}
          animate={{ scale: 1 }}
          transition={{ type: 'spring', stiffness: 300 }}
        >
          <MdError />
        </motion.div>
        <JobErrorNotice
          className="w-full max-w-md"
          message={error}
          code={errorCode}
          retryable={retryable}
          errorId={errorId}
        />
      </div>
    );
  }

  return (
    <>
      <ProcessingState
        progress={overallProgress}
        label={label}
        footer={
          <AnimatePresence>
            {status === 'complete' && (
              <motion.div
                className="flex items-center gap-sm font-medium text-primary-600 dark:text-primary-400"
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
              >
                <MdCheck className="text-lg" />
                <span>Fertig!</span>
              </motion.div>
            )}
          </AnimatePresence>
        }
      />
    </>
  );
};

export default AutoProcessingScreen;
