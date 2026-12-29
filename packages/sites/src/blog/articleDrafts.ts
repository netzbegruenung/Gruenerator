/**
 * Field inputs of an article that are not saved yet, and the order of its writes. Both live
 * outside the panel, which the editor unmounts: a failed save must not go with it.
 */
import { type SitePostFields } from '@gruenerator/contracts';
import { create } from 'zustand';

export type EditableField =
  'coverImage' | 'excerpt' | 'categories' | 'tags' | 'slug' | 'authorName' | 'metaDescription';

/** An input not saved yet, with the saved value it started from. */
interface Pending<T> {
  value: T;
  base: T;
}
export interface ArticleDraft {
  pending: { [K in EditableField]?: Pending<SitePostFields[K]> };
  errors: Partial<Record<EditableField, string>>;
}

const EMPTY: ArticleDraft = { pending: {}, errors: {} };

export const useArticleDraftStore = create<{ drafts: Record<string, ArticleDraft> }>(() => ({
  drafts: {},
}));

export const draftOf = (drafts: Record<string, ArticleDraft>, postId: string): ArticleDraft =>
  drafts[postId] ?? EMPTY;

export function updateDraft(postId: string, change: (draft: ArticleDraft) => ArticleDraft): void {
  useArticleDraftStore.setState(({ drafts }) => ({
    drafts: { ...drafts, [postId]: change(draftOf(drafts, postId)) },
  }));
}

const queues = new Map<string, Promise<unknown>>();

/** Runs after every earlier write on this article, so each one sees the `rev` it left. */
export function inArticleOrder<T>(postId: string, task: () => Promise<T>): Promise<T> {
  const next = (queues.get(postId) ?? Promise.resolve()).then(task);
  queues.set(
    postId,
    next.catch(() => undefined)
  );
  return next;
}

export function resetArticleDrafts(): void {
  queues.clear();
  useArticleDraftStore.setState({ drafts: {} });
}
