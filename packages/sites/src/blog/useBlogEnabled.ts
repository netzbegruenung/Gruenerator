import { useEditorPrefs } from '../stores/editorPrefsStore';

import { useSitePosts } from './blogApi';

/**
 * Whether the editor shows the way to the blog: switched on in Einstellungen, or the site already
 * has articles (then it stays on, `locked`, or they could no longer be reached). A list that did
 * not load counts as articles: better a way too many than articles nobody finds.
 */
export function useBlogEnabled(siteId: string): { enabled: boolean; locked: boolean } {
  const { data, isError } = useSitePosts(siteId);
  const switchedOn = useEditorPrefs((s) => s.blog);
  const hasPosts = data ? data.posts.length > 0 : isError;
  return { enabled: switchedOn || hasPosts, locked: hasPosts };
}
