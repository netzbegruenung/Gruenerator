import {
  ChatbotPage,
  CreatePreviewPage,
  CreateSitePage,
  EditPage,
  SiteMediaPicker,
  SitesOverviewPage,
} from '@gruenerator/sites';
import { useMemo } from 'react';
import { Navigate, useLocation, useMatch, useParams } from 'react-router-dom';

import { useHostAwareBack } from '../../hooks/useHostAwareBack';
import { isEmbedded } from '../../utils/platform';

import { SitesProviderWeb } from './SitesProviderWeb';

/**
 * `/sites` is the overview, `/sites/erstellen` creates a site, `/sites/<handle>` edits one.
 * `/sites/<handle>/blog` lists the site's articles, `/sites/<handle>/blog/<postId>` edits one.
 * `/sites/erstellen/vorschau` is only the creator's phone, for the app's native creator.
 * `/sites/neu` was the create path until 11/2026; old links land on the create page.
 */
export function SitesEditPage() {
  const back = useHostAwareBack('/');
  // In the app's WebView the overview is the app's native screen: back closes the WebView.
  const exit = isEmbedded() ? back : undefined;
  const params = useParams<{ handle: string; '*': string }>();
  // `/sites/erstellen` has its own route (with the sidebar), so it carries no `:handle`.
  const creating = useMatch('/sites/erstellen') !== null;
  const previewing = useMatch('/sites/erstellen/vorschau') !== null;
  // `chatbots` is a reserved handle; `/sites/chatbots/<slug>` edits a Chatbot.
  const chatbotSlug = useMatch('/sites/chatbots/:slug')?.params.slug ?? null;
  const handle = creating ? 'erstellen' : params.handle;
  // `/sites/:handle/*` is one route, so the editor stays mounted between the site and its blog.
  const [section, postId] = (params['*'] ?? '').split('/');
  const onBlog = section === 'blog';
  const blog = useMemo(() => (onBlog ? { postId: postId || null } : null), [onBlog, postId]);
  const state: unknown = useLocation().state;
  if (handle === 'neu') return <Navigate to="/sites/erstellen" replace state={state} />;
  return (
    <SitesProviderWeb>
      {chatbotSlug ? (
        <ChatbotPage slug={chatbotSlug} />
      ) : previewing ? (
        <CreatePreviewPage />
      ) : !handle ? (
        <SitesOverviewPage />
      ) : handle === 'erstellen' ? (
        <CreateSitePage />
      ) : (
        <EditPage handle={handle} onExit={exit} blog={blog} />
      )}
      <SiteMediaPicker />
    </SitesProviderWeb>
  );
}

export default SitesEditPage;
