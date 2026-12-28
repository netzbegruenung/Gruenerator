import { useIsCanvasMobile } from '@ggraphic/editor-chrome';
import { useCollaborators, PresenceAvatars } from '@gruenerator/collab';
import {
  buildSitePreviewSnapshot,
  siteDraftToSnapshotSource,
  siteFormLabel,
  type SiteRole,
} from '@gruenerator/contracts';
import { cn } from '@gruenerator/shared/utils';
import { type HocuspocusProvider } from '@hocuspocus/provider';
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { FiEye } from 'react-icons/fi';
import { useNavigate, useSearchParams } from 'react-router-dom';

import { ArticleEditorPage } from '../blog/ArticleEditorPage';
import { useLatestPostsPreview } from '../blog/blogApi';
import { BlogPage } from '../blog/BlogPage';
import { useBlogEnabled } from '../blog/useBlogEnabled';
import { LoadErrorState } from '../components/common/LoadErrorState';
import { SiteDraftProvider, useDraft, useDraftReader } from '../draft/SiteDraftContext';
import { useDraftFormat } from '../draft/useDraftFormat';
import { useSiteDraftSession } from '../draft/useSiteDraftSession';
import { useLeaveWarning } from '../hooks/useLeaveWarning';
import { type SiteData, useSite, useSiteLocale } from '../hooks/useSite';
import { useLanguagesEnabled } from '../hooks/useSiteLanguages';
import { SITE_EDIT_SLOTS } from '../inline/editSlots';
import { parseFieldPath } from '../preview/fieldPaths';
import { SitePreviewFrame } from '../preview/SitePreviewFrame';
import {
  usePreviewHighlight,
  usePreviewInsertMark,
  usePreviewSelection,
} from '../preview/usePreviewInteractions';
import { useSitesAssistant, useSitesNativeEditorBar, useSitesPaths } from '../SitesContext';
import { useEditorStore, type EditorSelection } from '../stores/editorStore';

import { SiteAssistantProvider } from './assistant/SiteAssistant';
import { BlockPicker } from './canvas/BlockPicker';
import { CanvasMenuAt, HeaderMenuAt } from './canvas/CanvasMenu';
import { CanvasToolbar } from './canvas/CanvasToolbar';
import { PhoneToolbar } from './canvas/PhoneToolbar';
import { imageTarget } from './canvas/targets';
import { useAnchorRect } from './canvas/useAnchorRect';
import { CANVAS_DEVICE_WIDTH, EditorHeader, type CanvasDevice } from './EditorHeader';
import { EditorSkeleton } from './EditorSkeleton';
import { TopBarIconButton } from './EditorTopBar';
import { PageDock } from './floating/PageDock';
import { useScrollCollapse } from './floating/scrollCollapse';
import { PreviewDialog } from './PreviewDialog';
import { PUBLISH_ADMINS_ONLY } from './publish/DeleteSiteDialog';
import { type SiteAction, usePublishControls } from './publish/usePublishControls';
import { SiteShareDialog } from './share/SiteShareDialog';
import { SiteSidebarPanel, SiteSidebarTabs } from './sidebar/SiteSidebar';
import { DESKTOP_RAIL } from './sidebar/tabs';
import { SiteNameMenu, type SiteNavigation, useHasNavigation } from './SiteNameMenu';
import { useCurrentPage, useSyncCurrentPage } from './useCurrentPage';
import { useNativeSiteBar } from './useNativeSiteBar';
import { useUndoShortcuts } from './useUndoShortcuts';

function DraftPreview({
  site,
  editable,
  underBar = false,
}: {
  site: SiteData;
  editable: boolean;
  underBar?: boolean;
}) {
  const locale = useSiteLocale();
  const draft = useDraft((d) => d);
  // A link page may show the articles of another of the person's websites.
  const postsFrom = draft.format?.kind === 'links' ? draft.format.postsFrom : undefined;
  const latestPosts = useLatestPostsPreview(postsFrom ?? site.id);
  const page = useCurrentPage();
  const setPage = useEditorStore((s) => s.setPage);
  const [frameDoc, setFrameDoc] = useState<Document | null>(null);
  // Scrolling down makes the phone's tab bar small (as on iOS 26) and closes a menu over it.
  const scrolled = useScrollCollapse(frameDoc, () => useEditorStore.getState().openDockMenu(null));
  const setPreviewScrolled = useEditorStore((s) => s.setPreviewScrolled);
  useEffect(() => setPreviewScrolled(scrolled), [scrolled, setPreviewScrolled]);
  useEffect(() => () => setPreviewScrolled(false), [setPreviewScrolled]);
  // On a phone the tab bar floats over the bottom of the preview (12px + 64px): the page gets
  // that much room at its end, so its last block can scroll clear of the bar. A sheet open
  // docks the bar under it, then the room is not needed.
  const isMobile = useIsCanvasMobile();
  const sheetOpen = useEditorStore((s) => s.sidebarTab !== null || s.elementPanel !== null);
  const floatingBar = editable && isMobile && !sheetOpen;
  // The editable canvas keeps hidden blocks (marked), so they can be selected and shown again.
  const snapshot = useMemo(
    () =>
      buildSitePreviewSnapshot(siteDraftToSnapshotSource(draft, site.legal), locale, {
        includeHidden: editable,
      }),
    [draft, site.legal, locale, editable]
  );
  useEffect(() => {
    const root = frameDoc?.documentElement;
    if (!root) return;
    root.style.setProperty(
      'padding-bottom',
      floatingBar ? 'calc(88px + env(safe-area-inset-bottom))' : ''
    );
    // The top bar lies over the page (`EditorHeader`): the page starts below it.
    root.style.setProperty('padding-top', underBar ? '64px' : '');
    return () => {
      root.style.removeProperty('padding-bottom');
      root.style.removeProperty('padding-top');
    };
  }, [frameDoc, floatingBar, underBar, snapshot]);
  return (
    <div className="relative h-full w-full">
      {editable && <PreviewInteractions doc={frameDoc} />}
      <SitePreviewFrame
        snapshot={snapshot}
        handle={site.subdomain}
        latestPosts={latestPosts}
        title="Vorschau der Website"
        className="block h-full w-full border-0"
        editable={editable}
        edit={editable ? SITE_EDIT_SLOTS : undefined}
        onFrameDocument={setFrameDoc}
        pageId={snapshot.sections.pages.some((entry) => entry.id === page.id) ? page.id : null}
        onPageLink={setPage}
      />
      {editable && <CanvasOverlay doc={frameDoc} />}
      {editable && <PageDock doc={frameDoc} />}
    </div>
  );
}

/** The toolbar over the page, for whatever is selected in it. */
function CanvasOverlay({ doc }: { doc: Document | null }) {
  // A click into a text or onto an image edits it in place; the block's tools stay away.
  const selection = useEditorStore((s) => (s.blockToolbar ? s.selection : null));
  const anchor = useAnchorRect(doc, selection);
  const menu = useEditorStore((s) => s.canvasMenu);
  const isMobile = useIsCanvasMobile();
  const menuSelection = useEditorStore((s) => (s.canvasMenu ? s.selection : null));
  return (
    <>
      {doc && menu?.header && <HeaderMenuAt doc={doc} menu={menu} />}
      {doc && menu && menuSelection && (
        <CanvasMenuAt doc={doc} menu={menu} selection={menuSelection} />
      )}
      {doc && <BlockPicker doc={doc} />}
      {selection && isMobile && <PhoneToolbar selection={selection} />}
      {selection && anchor && !isMobile && (
        <CanvasToolbar
          selection={selection}
          anchor={anchor}
          canvasWidth={doc?.defaultView?.innerWidth ?? 0}
          canvasHeight={doc?.defaultView?.innerHeight ?? 0}
        />
      )}
    </>
  );
}

/** The page being edited, at the width of the chosen device. */
export function PreviewPane({
  site,
  device,
  editable = true,
  underBar = false,
}: {
  site: SiteData;
  device: CanvasDevice;
  editable?: boolean;
  /** The top bar lies over the preview: the page starts below it. */
  underBar?: boolean;
}) {
  const width = CANVAS_DEVICE_WIDTH[device];
  return (
    <div className="flex h-full flex-col items-center">
      <div
        data-device={device}
        style={width ? { width } : undefined}
        className={cn(
          'min-h-0 w-full max-w-full flex-1 transition-[width] duration-300 motion-reduce:transition-none',
          width && 'bg-background-pure shadow-lg'
        )}
      >
        <DraftPreview site={site} editable={editable} underBar={underBar} />
      </div>
    </div>
  );
}

/** What visitors see now, for the preview's „Live“. */
export function LivePreview({
  site,
  published,
}: {
  site: SiteData;
  published: NonNullable<SiteData['published_snapshot']>;
}) {
  const currentPageId = useCurrentPage().id;
  const setPage = useEditorStore((s) => s.setPage);
  // The live version may not have the page the draft shows yet: then home.
  const pageId = published.sections.pages.some((entry) => entry.id === currentPageId)
    ? currentPageId
    : null;
  return (
    <SitePreviewFrame
      snapshot={published}
      handle={site.subdomain}
      title="Live-Stand der Website"
      className="block h-full w-full border-0"
      pageId={pageId}
      onPageLink={setPage}
    />
  );
}

/**
 * A link page or business card draws no fields to edit in place: a click on one opens it in
 * Einstellungen.
 */
function useFormFieldClicks(doc: Document | null): void {
  const isForm = useDraftFormat() !== null;
  useEffect(() => {
    if (!doc || !isForm) return;
    const open = (event: Event) => {
      const target = event.target as Element | null;
      const path = target?.closest?.('[data-field]')?.getAttribute('data-field');
      if (!path) return;
      if (parseFieldPath(path)?.kind !== 'site' && !path.startsWith('sections.format')) return;
      useEditorStore.getState().focusPath('settings', path);
    };
    doc.addEventListener('click', open);
    return () => doc.removeEventListener('click', open);
  }, [doc, isForm]);
}

/** A form is one page: it offers no way to a blog or to other languages. */
function useShownNav(nav: SiteNavigation): SiteNavigation {
  const isForm = useDraftFormat() !== null;
  return isForm ? { ...nav, hasBlog: false, hasLanguages: false } : nav;
}

/** The rail, told what the open site is (it is also used without a draft). */
function EditorRail(props: Omit<Parameters<typeof SiteSidebarTabs>[0], 'format'>) {
  return <SiteSidebarTabs {...props} format={useDraftFormat()} />;
}

function PreviewInteractions({ doc }: { doc: Document | null }) {
  useSyncCurrentPage();
  useUndoShortcuts(doc);
  const readDraft = useDraftReader();
  const hasImage = useCallback(
    (selection: EditorSelection) => imageTarget(selection, readDraft()) !== null,
    [readDraft]
  );
  usePreviewSelection(doc, hasImage);
  useFormFieldClicks(doc);
  usePreviewHighlight(doc);
  usePreviewInsertMark(doc);
  return null;
}

/** The header's height (border included); the desktop rail and panel start below it. */
const EDITOR_CHROME_VARS = {
  '--editor-topbar-height': '64px',
  // No rail on a desktop for now (`DESKTOP_RAIL`): the panel opens at the left edge.
  '--image-studio-tab-bar-width': DESKTOP_RAIL ? '76px' : '0px',
} as CSSProperties;

function HeaderPresence({
  provider,
  compact = false,
}: {
  provider: HocuspocusProvider;
  compact?: boolean;
}) {
  const collaborators = useCollaborators(provider);
  return (
    <PresenceAvatars collaborators={collaborators} compact={compact} maxVisible={compact ? 2 : 5} />
  );
}

/** Phone site menu: who else is in the editor, by name. */
function PresenceNote({ provider }: { provider: HocuspocusProvider }) {
  const collaborators = useCollaborators(provider);
  if (collaborators.length === 0) return null;
  return <span>Gerade dabei: {collaborators.map((user) => user.name).join(', ')}</span>;
}

type HeaderProps = Omit<Parameters<typeof EditorHeader>[0], 'menu' | 'publish'>;

/** Pages (and with them the way to add one) from the app's own menu: its bar has no name menu. */
function useNativeActions(nav: SiteNavigation, entries: SiteAction[]): SiteAction[] {
  const openMenu = useEditorStore((s) => s.openDockMenu);
  const hasNavigation = useHasNavigation(nav);
  return hasNavigation
    ? [{ key: 'pages', label: 'Seiten', onSelect: () => openMenu('pages') }, ...entries]
    : entries;
}

/** The header inside the draft provider: publishing reads the draft. */
function EditorTopBar({
  site,
  provider,
  nav: siteNav,
  entries,
  ...header
}: HeaderProps &
  Pick<Parameters<typeof usePublishControls>[0], 'site' | 'entries'> & {
    provider: HocuspocusProvider;
    nav: SiteNavigation;
  }) {
  const nav = useShownNav(siteNav);
  const nativeBar = useSitesNativeEditorBar();
  const native = nativeBar?.enabled === true;
  const { button, primary } = usePublishControls({ site, provider, entries, native });
  useNativeSiteBar(nativeBar, {
    canEdit: true,
    onPage: !nav.blogOpen,
    entries: useNativeActions(nav, entries),
    primary,
  });
  // The app draws the bar: only the anchor for the issue list and the page menu stay here.
  if (native) {
    return (
      <div className="relative flex h-0 justify-end pr-3">
        {button}
        <SiteNameMenu nav={nav} sheetOnly />
      </div>
    );
  }
  return (
    <EditorHeader
      {...header}
      menu={
        <SiteNameMenu
          nav={nav}
          badge={<HeaderPresence provider={provider} compact />}
          note={<PresenceNote provider={provider} />}
        />
      }
      publish={button}
    />
  );
}

/** Editors and viewers: publishing is for admins, so the preview has the place of its button. */
function MemberTopBar({
  provider,
  role,
  nav: siteNav,
  entries,
  ...header
}: HeaderProps & {
  provider: HocuspocusProvider;
  role: SiteRole;
  nav: SiteNavigation;
  entries: SiteAction[];
}) {
  const editable = role !== 'viewer';
  const nav = useShownNav(siteNav);
  const nativeBar = useSitesNativeEditorBar();
  const nativeActions = useNativeActions(nav, entries);
  useNativeSiteBar(nativeBar, {
    canEdit: editable,
    onPage: !nav.blogOpen,
    entries: editable ? nativeActions : entries,
  });
  if (nativeBar?.enabled) return <SiteNameMenu nav={nav} editable={editable} sheetOnly />;
  return (
    <EditorHeader
      {...header}
      editable={editable}
      menu={
        <SiteNameMenu
          nav={nav}
          editable={editable}
          badge={<HeaderPresence provider={provider} compact />}
          note={<PresenceNote provider={provider} />}
        />
      }
      publish={entries.map((entry) => (
        <TopBarIconButton
          key={entry.key}
          label={entry.label}
          onClick={(event) => entry.onSelect(event.currentTarget)}
        >
          <FiEye />
        </TopBarIconButton>
      ))}
    />
  );
}

export function SiteEditor({
  site,
  role,
  group,
  onBack,
  blog = null,
}: {
  site: SiteData;
  role: SiteRole;
  group: { id: string; name: string } | null;
  onBack?: () => void;
  /**
   * `/sites/<handle>/blog[/<postId>]`: the blog workspace beside the rail, the article list or one
   * article. One editor for both keeps the draft session and the chat connected across the switch.
   */
  blog?: { postId: string | null } | null;
}) {
  const session = useSiteDraftSession(site.id);
  const { publicOrigin } = useSite();
  const locale = useSiteLocale();
  const hasChat = useSitesAssistant() !== null;
  const hasLanguages = useLanguagesEnabled();
  const hasBlog = useBlogEnabled(site.id).enabled;
  const settingsOpen = useEditorStore((s) => s.sidebarTab === 'einstellungen');
  const openTab = useEditorStore((s) => s.openSidebarTab);
  const navigate = useNavigate();
  const paths = useSitesPaths();
  const [shareOpen, setShareOpen] = useState(false);
  // Dialogs hand focus back to whatever opened them.
  const shareReturnRef = useRef<HTMLElement | null>(null);
  const previewReturnRef = useRef<HTMLElement | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [device, setDevice] = useState<CanvasDevice>('desktop');
  const isMobile = useIsCanvasMobile();
  const previewScrolled = useEditorStore((s) => s.previewScrolled);
  const nativeBar = useSitesNativeEditorBar()?.enabled === true;
  useLeaveWarning(session.state === 'ready' && session.save !== 'saved');

  // The app links here for what it does not edit itself (`?bereich=einstellungen`).
  const [params] = useSearchParams();
  const openSettings = role === 'admin' && params.get('bereich') === 'einstellungen';
  // A link page or card is filled in there: on a desktop, where the panel leaves the page in view,
  // it opens with it.
  const startsInSettings = Boolean(site.sections?.format) && !isMobile;
  useEffect(() => {
    if (openSettings || (startsInSettings && role !== 'viewer')) openTab('einstellungen');
  }, [openSettings, startsInSettings, role, openTab]);

  // The editor store is module state: leave no selection or open panel behind for the next visit.
  useEffect(
    () => () =>
      useEditorStore.setState({
        selection: null,
        elementPanel: null,
        sidebarTab: null,
        dockMenu: null,
        canvasMenu: null,
        blockToolbar: true,
        insertTarget: null,
        insertPreview: null,
      }),
    []
  );

  // One article: its own editor (bar, chat, blocks). It reads and saves over REST, not through
  // the draft session, so it neither waits for it nor fails with it. The rail only where the
  // desktop has one: without it the rail is the site chat's launcher, which leaves the article.
  if (blog?.postId) {
    return (
      <ArticleEditorPage
        site={site}
        role={role}
        locale={locale}
        publicOrigin={publicOrigin}
        postId={blog.postId}
        rail={
          DESKTOP_RAIL && role !== 'viewer' ? (
            <SiteSidebarTabs handle={site.subdomain} blogOpen />
          ) : null
        }
      />
    );
  }

  // The article list reads over REST too: where the draft cannot be opened it still shows,
  // without the editor's bar and rail.
  if (
    blog !== null &&
    (session.state === 'unavailable' || session.state === 'error' || session.state === 'tooLarge')
  ) {
    return <BlogPage site={site} role={role} locale={locale} publicOrigin={publicOrigin} />;
  }

  switch (session.state) {
    case 'preparing':
    case 'connecting':
      return <EditorSkeleton label="Entwurf wird geöffnet" />;
    case 'unavailable':
      return (
        <LoadErrorState title="Der Entwurf ist gerade nicht erreichbar" onRetry={session.retry} />
      );
    case 'error':
      return <LoadErrorState onRetry={session.retry} />;
    case 'tooLarge':
      return (
        <LoadErrorState
          title="Entwurf zu groß"
          message="Dein Entwurf überschreitet die erlaubte Größe. Entferne Bilder oder Texte und lade die Seite neu."
        />
      );
    case 'ready': {
      const openPreview = (from: HTMLElement | null) => {
        previewReturnRef.current = from;
        setPreviewOpen(true);
      };
      const openShare = (from: HTMLElement | null) => {
        shareReturnRef.current = from;
        setShareOpen(true);
      };
      // The page runs under the top bar, which shrinks to glass while it scrolls down. Not for a
      // viewer (no tools to make room for) and not where an editor's note sits under the bar.
      // In the app the native bar sits above the WebView, not over the page.
      const underBar =
        !nativeBar && blog === null && (role === 'admin' || (role === 'editor' && isMobile));
      const compactBar = underBar && previewScrolled;
      const header = {
        save: session.save,
        overlay: underBar,
        compact: compactBar,
        device,
        onDeviceChange: setDevice,
        onBack,
        settingsOpen,
        // On a phone Einstellungen is a tab of the bar below.
        ...(role !== 'viewer' &&
          !isMobile && {
            onSettings: () => {
              openTab(settingsOpen ? null : 'einstellungen');
              if (blog !== null) void navigate(paths.site(site.subdomain));
            },
          }),
      };
      const nav: SiteNavigation = {
        handle: site.subdomain,
        hasBlog,
        hasLanguages,
        blogOpen: blog !== null,
      };
      const previewAction: SiteAction = {
        key: 'preview',
        label: 'Vorschau',
        onSelect: openPreview,
      };
      const liveUrl =
        site.is_published && publicOrigin ? `${publicOrigin}/${site.subdomain}` : null;
      const adminActions: SiteAction[] = [
        previewAction,
        ...(liveUrl
          ? [
              {
                key: 'live-open',
                label: 'Website öffnen',
                onSelect: () => window.open(liveUrl, '_blank', 'noopener'),
              },
            ]
          : []),
        { key: 'share', label: 'Teilen & Zugriff', onSelect: openShare },
      ];
      const rail = role !== 'viewer' && (
        <EditorRail handle={site.subdomain} blogOpen={blog !== null} hasBlog={hasBlog} />
      );
      const blogOpen = blog !== null;
      return (
        <SiteDraftProvider ydoc={session.ydoc}>
          <SiteAssistantProvider siteId={site.id} role={role}>
            {/* The sidebar chrome lays out against this root (`data-editor-chrome-root`): on desktop
              the rail sits left of the page and the panel opens beside it; on a phone the tab bar
              is at the bottom and the panel is a sheet between page and tab bar. */}
            <div
              data-editor-chrome-root=""
              style={
                {
                  ...EDITOR_CHROME_VARS,
                  '--editor-topbar-height': compactBar ? '52px' : '64px',
                } as CSSProperties
              }
              className={cn(
                'relative flex h-dvh min-h-0 flex-col bg-grey-100 dark:bg-grey-800',
                // On a phone the panel is a sheet below the bar and follows it when it shrinks. On a
                // desktop it reaches the top: the bar moves aside for it (`--canvas-panel-width`).
                '[&_.sidebar-panel]:transition-[top] [&_.sidebar-panel]:duration-[280ms] motion-reduce:[&_.sidebar-panel]:transition-none',
                'canvas-mobile:[&_.sidebar-panel]:top-0',
                // The sheet's title takes the row, so a „Zurück“ before it (`Subview`) sits beside it.
                'max-canvas-mobile:[&_.sidebar-panel>div:first-child_h2]:flex-1'
              )}
            >
              {/* The bar is absolute: this box carries it aside while a panel reaches the top. */}
              <div className="relative shrink-0 transition-[margin] duration-[280ms] ease-[cubic-bezier(.2,.8,.2,1)] motion-reduce:transition-none canvas-mobile:ml-[var(--canvas-panel-width,0px)]">
                {role === 'admin' ? (
                  <EditorTopBar
                    site={site}
                    provider={session.provider}
                    nav={nav}
                    entries={adminActions}
                    workspace={blogOpen ? 'blog' : 'site'}
                    {...header}
                  >
                    <HeaderPresence provider={session.provider} />
                  </EditorTopBar>
                ) : (
                  <MemberTopBar
                    provider={session.provider}
                    role={role}
                    nav={nav}
                    entries={[previewAction]}
                    workspace={blogOpen ? 'blog' : 'site'}
                    {...header}
                  >
                    <HeaderPresence provider={session.provider} />
                  </MemberTopBar>
                )}
              </div>
              {role !== 'admin' && (
                // Same left inset as the preview below: the sidebar rail overlays this column.
                <div
                  // An editor finds the note in Einstellungen on a phone; a viewer keeps it, it is
                  // the only sign the page cannot be changed.
                  className={
                    role === 'viewer'
                      ? 'border-b border-grey-200 bg-background-pure dark:border-grey-700'
                      : 'border-b border-grey-200 bg-background-pure dark:border-grey-700 max-md:hidden canvas-mobile:pl-[calc(var(--image-studio-tab-bar-width)+var(--canvas-panel-width,0px))]'
                  }
                >
                  <p className="m-0 px-md py-xs text-sm text-grey-600 dark:text-grey-400">
                    {PUBLISH_ADMINS_ONLY}
                  </p>
                </div>
              )}
              {role !== 'viewer' && (
                <div className="absolute bottom-0 left-0 top-[var(--editor-topbar-height)] z-[120] transition-[top] duration-[280ms] ease-[cubic-bezier(.2,.8,.2,1)] motion-reduce:transition-none max-canvas-mobile:contents">
                  {rail}
                </div>
              )}
              <div
                className={
                  role === 'viewer'
                    ? 'min-h-0 flex-1'
                    : 'min-h-0 flex-1 canvas-mobile:pl-[calc(var(--image-studio-tab-bar-width)+var(--canvas-panel-width,0px))]'
                }
              >
                {blogOpen ? (
                  <BlogPage
                    site={site}
                    role={role}
                    locale={locale}
                    publicOrigin={publicOrigin}
                    onDraftInChat={
                      hasChat
                        ? () => {
                            openTab('chat');
                            void navigate(paths.site(site.subdomain));
                          }
                        : null
                    }
                  />
                ) : (
                  <PreviewPane
                    site={site}
                    device={device}
                    editable={role !== 'viewer'}
                    underBar={underBar}
                  />
                )}
              </div>
              {role !== 'viewer' && <SiteSidebarPanel />}
              {role === 'admin' && (
                <SiteShareDialog
                  label={siteFormLabel(site.sections?.format)}
                  site={site}
                  isProjectSite={group !== null}
                  open={shareOpen}
                  onOpenChange={setShareOpen}
                  returnFocusRef={shareReturnRef}
                />
              )}
              <PreviewDialog
                open={previewOpen}
                onOpenChange={setPreviewOpen}
                returnFocusRef={previewReturnRef}
                live={
                  site.published_snapshot && (
                    <LivePreview site={site} published={site.published_snapshot} />
                  )
                }
              >
                <DraftPreview site={site} editable={false} />
              </PreviewDialog>
            </div>
          </SiteAssistantProvider>
        </SiteDraftProvider>
      );
    }
  }
}
