import { type CreatePdfCommentBody } from '@gruenerator/contracts';
import { getContractsClient } from '@gruenerator/shared/api';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';

import { usePdfCommentsStore } from './pdfCommentsStore';
import { usePdfRemoteStore } from './pdfRemoteStore';

export const COMMENTS_POLL_MS = 30_000;

const keyOf = (documentId: string) => ['pdf-comments', documentId] as const;

/** Comments of a document; polled every 30 s, refetched at once via `useCommentsSync`. */
export function useComments(documentId: string, enabled = true) {
  return useQuery({
    queryKey: keyOf(documentId),
    queryFn: async () => {
      const res = await getContractsClient().pdfEditor.listComments({ params: { id: documentId } });
      if (res.status !== 200) throw new Error('Kommentare konnten nicht geladen werden.');
      return res.body.comments;
    },
    enabled: enabled && !!documentId,
    refetchInterval: COMMENTS_POLL_MS,
  });
}

export function useCommentActions(documentId: string) {
  const queryClient = useQueryClient();
  const done = () => {
    usePdfCommentsStore.getState().bumpVersion();
    return queryClient.invalidateQueries({ queryKey: keyOf(documentId) });
  };
  const create = useMutation({
    mutationFn: async (body: CreatePdfCommentBody) => {
      const res = await getContractsClient().pdfEditor.createComment({
        params: { id: documentId },
        body,
      });
      if (res.status !== 201) throw new Error('Kommentar konnte nicht gespeichert werden.');
      return res.body;
    },
    onSuccess: done,
  });
  const resolve = useMutation({
    mutationFn: async ({ commentId, resolved }: { commentId: string; resolved: boolean }) => {
      const res = await getContractsClient().pdfEditor.updateComment({
        params: { id: documentId, commentId },
        body: { resolved },
      });
      if (res.status !== 200) throw new Error('Kommentar konnte nicht geändert werden.');
      return res.body;
    },
    onSuccess: done,
  });
  return { create, resolve };
}

/** Refetches the comments as soon as another person's `commentsVersion` goes up. Mount once per page. */
export function useCommentsSync(documentId: string) {
  const queryClient = useQueryClient();
  const remote = usePdfRemoteStore((s) => s.remote);
  const seen = useRef(new Map<number, number>());
  useEffect(() => {
    let raised = false;
    for (const r of remote) {
      const before = seen.current.get(r.clientId) ?? 0;
      if (r.commentsVersion > before) raised = true;
      seen.current.set(r.clientId, r.commentsVersion);
    }
    if (raised && documentId) {
      void queryClient.invalidateQueries({ queryKey: keyOf(documentId) });
    }
  }, [remote, documentId, queryClient]);
}
