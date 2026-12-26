/**
 * Captions of the shown version plus the person's unsaved edits. The edits are
 * keyed by sentence and compared with the caption text as it is now, so a
 * refetch, a new version or a failed save leaves them alone.
 */
import { type VideoAiProjectDto } from '@gruenerator/contracts';
import { announce } from '@gruenerator/ui';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { captionSentences, changedSentences } from './captionText';
import { useProjectStore } from './useProjectStore';
import { applyOps, timelineQuery } from './videoAiApi';

/** Most changes the API takes in one version. */
const MAX_OPS = 20;

export function useCaptionDrafts(project: VideoAiProjectDto) {
  const queryClient = useQueryClient();
  const { scope, store, baseVersion, refetch } = useProjectStore(project);
  const timeline = useQuery({
    ...timelineQuery(project.id, project.version ?? 1),
    placeholderData: keepPreviousData,
  });
  const [drafts, setDrafts] = useState<ReadonlyMap<string, string>>(new Map());
  const sentences = captionSentences(timeline.data?.words ?? []);
  const changed = changedSentences(sentences, drafts);

  const save = useMutation({
    scope,
    mutationFn: async (sent: typeof changed) => {
      const next = await applyOps(project.id, {
        baseVersion: baseVersion(),
        ops: sent.map((s) => ({ kind: 'correct_caption' as const, ...s })),
      });
      // The new sentences first, so the old ones do not flash up in between.
      await queryClient.prefetchQuery(timelineQuery(project.id, next.version ?? 1));
      return next;
    },
    onSuccess: (next, sent) => {
      store(next);
      setDrafts((old) => {
        const rest = new Map(old);
        for (const s of sent) rest.delete(s.unitId);
        return rest;
      });
      announce('Untertitel gespeichert.');
    },
    // Perhaps the cut moved on elsewhere: get it, the edits stay for a second try.
    onError: () => void refetch(),
  });

  return {
    sentences,
    drafts,
    changed,
    loadFailed: timeline.isError,
    reload: () => void timeline.refetch(),
    /** The sentences on screen still belong to the version before. */
    outdated: timeline.isPlaceholderData,
    saving: save.isPending,
    error: save.error?.message ?? null,
    edit: (unitId: string, text: string) => setDrafts((old) => new Map(old).set(unitId, text)),
    reset: (unitId: string) =>
      setDrafts((old) => {
        const rest = new Map(old);
        rest.delete(unitId);
        return rest;
      }),
    discard: () => {
      setDrafts(new Map());
      save.reset();
    },
    save: () => save.mutate(changed.slice(0, MAX_OPS)),
    maxPerSave: MAX_OPS,
  };
}

export type CaptionDrafts = ReturnType<typeof useCaptionDrafts>;
