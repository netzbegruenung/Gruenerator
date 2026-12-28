import { type CommentBlock } from '@gruenerator/contracts';
import { ApiError, getContractsClient } from '@gruenerator/shared/api';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { withReactionSummaries } from './boardCommentReactions';

export const boardCommentsKey = (boardId: string | undefined, cardId: string) => [
  'board-comments',
  boardId,
  cardId,
];

/**
 * ts-rest puts a path param into the URL as it is, and a design's id
 * (`<Seite>:<Element>`) can hold an element id a template or the AI made up.
 */
const cardParam = (cardId: string) => encodeURIComponent(cardId);

export const boardCommentCountsKey = (boardId: string | undefined) => [
  'board-comment-counts',
  boardId,
];

/** Comment count per card id of a board; a whiteboard element id is a card id (ADR: no migration). */
export function useBoardCommentCounts(boardId: string | undefined) {
  return useQuery({
    queryKey: boardCommentCountsKey(boardId),
    queryFn: async () => {
      const client = getContractsClient();
      const result = await client.boardComments.getCommentCounts({
        params: { boardId: boardId! },
      });
      if (result.status !== 200) {
        throw new ApiError(result.status, `Failed to load comment counts (HTTP ${result.status})`);
      }
      return result.body.counts;
    },
    enabled: !!boardId,
    staleTime: 30_000,
  });
}

/**
 * Typed comment thread for a board card (/api/board-comments/*). Covers list,
 * create and delete; reactions go through `useToggleReaction` on the same key. Form-state side effects stay in the
 * component via per-call onSuccess; the hook owns query invalidation.
 */
export function useBoardComments(boardId: string | undefined, cardId: string) {
  const queryClient = useQueryClient();
  const queryKey = boardCommentsKey(boardId, cardId);

  const commentsQuery = useQuery({
    queryKey,
    queryFn: async () => {
      if (!boardId) return [];
      const client = getContractsClient();
      const result = await client.boardComments.listComments({
        params: { boardId, cardId: cardParam(cardId) },
      });
      if (result.status !== 200) {
        throw new ApiError(result.status, `Failed to load comments (HTTP ${result.status})`);
      }
      return withReactionSummaries(result.body);
    },
    enabled: !!boardId && !!cardId,
    staleTime: 30_000,
  });

  const addComment = useMutation({
    mutationFn: async ({ blocks, parentId }: { blocks: CommentBlock[]; parentId?: string }) => {
      const client = getContractsClient();
      const result = await client.boardComments.createComment({
        params: { boardId: boardId!, cardId: cardParam(cardId) },
        body: {
          blocks,
          ...(parentId !== undefined && { parentId }),
        },
      });
      if (result.status !== 201) {
        throw new ApiError(result.status, `Failed to add comment (HTTP ${result.status})`);
      }
      return result.body;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey });
      void queryClient.invalidateQueries({ queryKey: boardCommentCountsKey(boardId) });
    },
  });

  const deleteComment = useMutation({
    mutationFn: async (commentId: string) => {
      const client = getContractsClient();
      const result = await client.boardComments.deleteComment({
        params: { boardId: boardId!, commentId },
        body: {},
      });
      if (result.status !== 200) {
        throw new ApiError(result.status, `Failed to delete comment (HTTP ${result.status})`);
      }
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey });
      void queryClient.invalidateQueries({ queryKey: boardCommentCountsKey(boardId) });
    },
  });

  return { commentsQuery, addComment, deleteComment };
}
