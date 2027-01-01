import { useEffect } from 'react';

import { setStreamWrapUp } from '../runtime/resumableStream';

import type { GrueneratorMessageMetadata } from '../runtime/GrueneratorModelAdapter/types';
import type { AssistantRuntime } from '@assistant-ui/react';

/**
 * Lets a message queued during a run end that run after its current step, so a
 * correction does not wait until all the work it corrects is done.
 *
 * The queue itself cannot do that: `LocalRuntime` builds it without a `cancel`
 * driver, and a plain abort would lose the finished tool results. So the server
 * is asked to end the turn regularly. The run then finishes like any other, and
 * the queue sends its head with attachments and `runConfig` untouched.
 *
 * Only a message queued DURING the run counts. One that was already waiting
 * when the run started was written before it, says nothing about it, and would
 * otherwise cut every answer of a prepared series short. Removing the message
 * before the step ends takes the request back.
 */
export function useQueueWrapUp(runtime: AssistantRuntime): void {
  useEffect(() => {
    const { thread } = runtime;
    /** The message being written. Not `isRunning`: the queue starts the next
     *  run in the same tick, so subscribers may never see it turn false. */
    let runId: string | null = null;
    /** Waiting since before this run. */
    let earlier = new Set<string>();
    let streamId: string | null = null;
    let requested = false;

    const sync = () => {
      const { isRunning, messages } = thread.getState();
      const last = messages.at(-1);
      const queued = thread.composer.getState().queue;

      const currentRun = isRunning && last ? last.id : null;
      if (currentRun !== runId) {
        runId = currentRun;
        earlier = new Set(queued.map((item) => item.id));
      }
      if (runId === null || last?.role !== 'assistant') return;

      const custom = last.metadata.custom as GrueneratorMessageMetadata;
      if (!custom.streamId) return;
      // Also mid-run: a turn that paused for a browser tool goes on under a new
      // stream, which knows nothing of the request yet.
      if (custom.streamId !== streamId) {
        streamId = custom.streamId;
        requested = false;
      }

      const wanted = queued.some((item) => !earlier.has(item.id));
      if (wanted === requested) return;
      requested = wanted;
      setStreamWrapUp(streamId, wanted);
    };

    sync();
    const offThread = thread.subscribe(sync);
    const offComposer = thread.composer.subscribe(sync);
    return () => {
      offThread();
      offComposer();
    };
  }, [runtime]);
}
