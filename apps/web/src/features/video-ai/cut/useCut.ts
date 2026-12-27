/** Every change to the cut from this page, one after another on the newest version. */
import { type VideoAiOp, type VideoAiProjectDto } from '@gruenerator/contracts';
import { useMutation } from '@tanstack/react-query';
import { toast } from 'sonner';

import { useProjectStore } from '../useProjectStore';
import { applyOps, revise, selectVersion, setChange } from '../videoAiApi';

const onError = (error: Error) => toast.error(error.message);

export interface CorrectionWish {
  feedback: string;
  sceneId: string | null;
  /** The place the person has selected, in seconds of the reel. */
  times: number[];
}

export function useCut(project: VideoAiProjectDto) {
  const { scope, store, baseVersion } = useProjectStore(project);
  const ops = useMutation({
    scope,
    mutationFn: (list: VideoAiOp[]) =>
      applyOps(project.id, { baseVersion: baseVersion(), ops: list }),
    onSuccess: store,
    onError,
  });
  const change = useMutation({
    scope,
    mutationFn: ({ id, active }: { id: string; active: boolean }) =>
      setChange(project.id, id, { baseVersion: baseVersion(), active }),
    onSuccess: store,
    onError,
  });
  const version = useMutation({
    scope,
    mutationFn: (v: number) => selectVersion(project.id, v),
    onSuccess: store,
    onError,
  });
  const round = useMutation({
    scope,
    mutationFn: (wish: CorrectionWish) =>
      revise(project.id, { baseVersion: baseVersion(), ...wish }),
    onSuccess: ({ project: next }) => store(next),
  });

  const { versions } = project;
  const current = versions.find((v) => v.version === project.version) ?? null;
  return {
    /** Free changes by hand; each call is one step in the history. */
    apply: ops.mutate,
    applying: ops.isPending,
    setChange: change.mutate,
    show: version.mutate,
    round,
    undoTo: versions.find((v) => v.version === current?.base)?.version ?? null,
    /** Undo goes to the version this one was made from, redo to the newest one made from it. */
    redoTo: current
      ? (versions.filter((v) => v.base === current.version).at(-1)?.version ?? null)
      : null,
  };
}
export type Cut = ReturnType<typeof useCut>;
