import { type SitePost, type SitePostFields, sitePostSlugProblem } from '@gruenerator/contracts';
import { useCallback, useEffect, useRef, useState } from 'react';

import { BlogApiError, useSitePostActions } from './blogApi';

export type ArticleSaveState = 'saved' | 'saving' | 'unsaved' | 'conflict' | 'error';

const SAVE_DELAY_MS = 800;

export function fieldsOf(post: SitePost): SitePostFields {
  return {
    title: post.title,
    slug: post.slug,
    excerpt: post.excerpt,
    body: post.body,
    coverImage: post.coverImage,
    coverImageFocus: post.coverImageFocus,
    authorName: post.authorName,
    metaDescription: post.metaDescription,
    categories: post.categories.map((term) => term.name),
    tags: post.tags.map((term) => term.name),
  };
}

/**
 * The editor's copy of an article, saved a moment after each change with the `rev` it was read
 * at. One save runs at a time; changes made meanwhile go out with the next. A save refused
 * because someone else saved first stops autosave (`conflict`) until the page reloads the
 * article — overwriting their change silently is what the `rev` exists to prevent.
 */
export type ArticleDraft = ReturnType<typeof useArticleDraft>;

export function useArticleDraft(siteId: string, post: SitePost) {
  const { update } = useSitePostActions(siteId);
  const [fields, setFields] = useState(() => fieldsOf(post));
  // The latest fields outside React's queue: state updaters must stay pure (React replays them).
  const latest = useRef(fields);
  const [state, setState] = useState<ArticleSaveState>('saved');
  const [saved, setSaved] = useState(post);
  const rev = useRef(post.rev);
  const savedSlug = useRef(post.slug);
  const pending = useRef<SitePostFields | null>(null);
  const inflight = useRef<Promise<void> | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stopped = useRef(false);
  const flushRef = useRef<() => Promise<void>>(() => Promise.resolve());

  const save = useCallback(
    async (next: SitePostFields) => {
      setState('saving');
      // The address goes out only when it was changed here, and not while half-typed: the
      // server refuses the whole save for a bad one, and an untouched address follows the title.
      const { slug, ...rest } = next;
      const sendSlug = slug !== savedSlug.current && sitePostSlugProblem(slug) === null;
      try {
        const post = await update.mutateAsync({
          postId: saved.id,
          body: { ...rest, ...(sendSlug ? { slug } : {}), rev: rev.current },
        });
        rev.current = post.rev;
        const before = savedSlug.current;
        savedSlug.current = post.slug;
        if (post.slug !== slug) {
          // The server gave the address (from the title): show it unless edited meanwhile.
          if (latest.current.slug === before) {
            latest.current = { ...latest.current, slug: post.slug };
            setFields(latest.current);
          }
          if (pending.current?.slug === before) {
            pending.current = { ...pending.current, slug: post.slug };
          }
        }
        setSaved(post);
        setState(pending.current ? 'unsaved' : 'saved');
        // Typed while this save ran: its own timer may have fired into the running save.
        if (pending.current && !timer.current) {
          timer.current = setTimeout(() => void flushRef.current(), SAVE_DELAY_MS);
        }
      } catch (error) {
        if (error instanceof BlogApiError && error.changedElsewhere) {
          stopped.current = true;
          setState('conflict');
        } else {
          pending.current ??= next;
          setState('error');
        }
      }
    },
    [saved.id, update]
  );

  /** Starts a save of what is waiting, or joins the one running. */
  const flush = useCallback((): Promise<void> => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    if (inflight.current) return inflight.current;
    const next = pending.current;
    if (!next || stopped.current) return Promise.resolve();
    pending.current = null;
    inflight.current = save(next).finally(() => {
      inflight.current = null;
    });
    return inflight.current;
  }, [save]);
  useEffect(() => {
    flushRef.current = flush;
  }, [flush]);

  /**
   * Resolves once every change is saved, or saving stopped (before publishing), to the `rev` the
   * article has then. Read it from here: a render's `saved` is from before the last save.
   */
  const settle = useCallback(async (): Promise<number> => {
    while ((inflight.current || pending.current) && !stopped.current) {
      const before = pending.current;
      await flush();
      // A failed save puts its fields back; do not spin on it.
      if (pending.current === before && !inflight.current) break;
    }
    return rev.current;
  }, [flush]);

  const change = useCallback(
    (patch: Partial<SitePostFields>) => {
      const next = { ...latest.current, ...patch };
      latest.current = next;
      pending.current = next;
      setFields(next);
      if (stopped.current) return;
      setState('unsaved');
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void flush(), SAVE_DELAY_MS);
    },
    [flush]
  );

  // Leaving the page saves what is still waiting. Only on unmount: `flush` changes identity
  // with every new mutation object, and a cleanup keyed on it would save on each of those.
  useEffect(
    () => () => {
      if (pending.current && !stopped.current) void flushRef.current();
    },
    []
  );

  return {
    fields,
    change,
    settle,
    state,
    /** The article as last saved: status, rev, address and dates as the server has them. */
    saved,
    /** After publishing: the server's answer becomes the saved state. */
    accept: (post: SitePost) => {
      rev.current = post.rev;
      savedSlug.current = post.slug;
      setSaved(post);
    },
  };
}
