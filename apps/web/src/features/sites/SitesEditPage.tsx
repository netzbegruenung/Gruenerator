import {
  ChatbotPage,
  CreatePreviewPage,
  CreateSitePage,
  EditPage,
  FormatOverviewPage,
  SiteMediaPicker,
} from '@gruenerator/sites';
import { useMemo, useState } from 'react';
import { Navigate, useLocation, useMatch, useParams } from 'react-router-dom';

import { useDocumentTitle } from '../../components/hooks/useDocumentTitle';
import { useHostAwareBack } from '../../hooks/useHostAwareBack';
import { isDesktopApp, isEmbedded } from '../../utils/platform';

import { SitesProviderWeb } from './SitesProviderWeb';

/**
 * `/sites/erstellen` creates a site, `/sites/<handle>` edits one. The overview is the Workplace
 * (`/workplace?typ=site`), where `/sites` redirects.
 * `/sites/<handle>/blog` lists the site's articles, `/sites/<handle>/blog/<postId>` edits one.
 * `/sites/erstellen/vorschau` is only the creator's phone, for the app's native creator.
 * `/sites/erstellen/formate` chooses the design of a link page or business card and creates it.
 * `/sites/neu` was the create path until 11/2026; old links land on the create page.
 */
export function SitesEditPage() {
  const back = useHostAwareBack('/');
  // In the app's WebView the overview is the app's native screen: back closes the WebView.
  // In the desktop app the editor has a tab of its own, which closes it.
  const exit = isEmbedded() ? back : isDesktopApp() ? null : undefined;
  const [title, setTitle] = useState<string | null>(null);
  const params = useParams<{ handle: string; '*': string }>();
  // `/sites/erstellen` has its own route (with the sidebar), so it carries no `:handle`.
  const creating = useMatch('/sites/erstellen') !== null;
  const previewing = useMatch('/sites/erstellen/vorschau') !== null;
  const choosing = useMatch('/sites/erstellen/formate') !== null;
  // `chatbots` is a reserved handle; `/sites/chatbots/<slug>` edits a Chatbot.
  const chatbotSlug = useMatch('/sites/chatbots/:slug')?.params.slug ?? null;
  const handle = creating ? 'erstellen' : (params.handle ?? '');
  // `/sites/:handle/*` is one route, so the editor stays mounted between the site and its blog.
  const [section, postId] = (params['*'] ?? '').split('/');
  const onBlog = section === 'blog';
  const blog = useMemo(() => (onBlog ? { postId: postId || null } : null), [onBlog, postId]);
  const state: unknown = useLocation().state;
  useDocumentTitle(handle && handle !== 'erstellen' ? title : null);
  if (handle === 'neu') return <Navigate to="/sites/erstellen" replace state={state} />;
  return (
    <SitesProviderWeb>
      {chatbotSlug ? (
        <ChatbotPage slug={chatbotSlug} {...(isEmbedded() ? { onExit: back } : {})} />
      ) : previewing ? (
        <CreatePreviewPage />
      ) : choosing ? (
        <FormatOverviewPage />
      ) : handle === 'erstellen' ? (
        <CreateSitePage />
      ) : (
        <EditPage handle={handle} onExit={exit} onTitle={setTitle} blog={blog} />
      )}
      <SiteMediaPicker />
    </SitesProviderWeb>
  );
}

export default SitesEditPage;
