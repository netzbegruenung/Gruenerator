import '@ggraphic/editor-chrome/styles.css';

import { SIDEBAR_PANEL_ID, SidebarPanel, useIsCanvasMobile } from '@ggraphic/editor-chrome';
import { formatBlockTypes, siteBlocksOf, type SiteFormat } from '@gruenerator/contracts';
import { cn, Popover, PopoverAnchor, PopoverContent } from '@gruenerator/ui';
import { useEffect, useRef, type ReactNode } from 'react';
import { FiList, FiX } from 'react-icons/fi';
import { useNavigate } from 'react-router-dom';

import { LanguageSettings } from '../../components/editor/settings/LanguageSettings';
import { SettingsPanel } from '../../components/editor/settings/SettingsPanel';
import { useDraft } from '../../draft/SiteDraftContext';
import { useLanguagesEnabled } from '../../hooks/useSiteLanguages';
import { useSitesAssistant, useSitesPaths } from '../../SitesContext';
import { useEditorPrefs } from '../../stores/editorPrefsStore';
import { useEditorStore } from '../../stores/editorStore';
import { SiteAssistantTab } from '../assistant/SiteAssistant';
import { SITE_BLOCK_UI } from '../blockUi';
import { SelectionForm } from '../canvas/SelectionForm';
import { GLASS } from '../floating/glass';
import { LayersMenu, keepOpenFor } from '../floating/LayersMenu';

import { BlocksPanel } from './BlocksPanel';
import { SiteTabBar } from './SiteTabBar';
import { DESKTOP_RAIL, SIDEBAR_TABS, type SidebarTabId } from './tabs';
import { useAddedBlock } from './useAddedBlock';

/**
 * The rail's tab bar: a vertical rail on desktop, a floating bar over the preview on a phone
 * (with the layers entry when switched on in Einstellungen). „Blog“ is not a
 * panel but the blog workspace (`/sites/<handle>/blog`); from there every other tab leads back
 * to the page with its panel open.
 */
export function SiteSidebarTabs({
  handle,
  blogOpen = false,
  hasBlog = false,
  format = null,
}: {
  /** The site's address; without it there is no blog tab (tests, previews). */
  handle?: string;
  /** The blog workspace is shown: its tab is the active one. */
  blogOpen?: boolean;
  /** The site uses its blog (`useBlogEnabled`). */
  hasBlog?: boolean;
  /** The form of the site; null for a website. */
  format?: SiteFormat | null;
}) {
  const tab = useEditorStore((s) => s.sidebarTab);
  const openTab = useEditorStore((s) => s.openSidebarTab);
  const hasChat = useSitesAssistant() !== null;
  const hasLanguages = useLanguagesEnabled();
  const paths = useSitesPaths();
  const navigate = useNavigate();
  const isMobile = useIsCanvasMobile();
  const layersOn = useEditorPrefs((s) => s.layers);
  const menu = useEditorStore((s) => s.dockMenu);
  const setMenu = useEditorStore((s) => s.openDockMenu);
  // A sheet open: the floating bar docks under it instead of covering its bottom.
  const sheetOpen = useEditorStore((s) => s.sidebarTab !== null || s.elementPanel !== null);
  const toolsOpen = useEditorStore(
    (s) =>
      s.selection !== null && s.blockToolbar && s.sidebarTab === null && s.elementPanel === null
  );
  // Outside the blog, where the page preview scrolls.
  const previewScrolled = useEditorStore((s) => s.previewScrolled) && !blogOpen;
  const navRef = useRef<HTMLElement>(null);
  // The layers belong to the page editor, not to the blog workspace.
  // A form is one page with its own order: no layers, blog or languages, and blocks only where
  // it draws some.
  const isForm = format !== null;
  const showLayers = isMobile && layersOn && handle !== undefined && !blogOpen && !isForm;
  const layersOpen = showLayers && menu === 'order';
  // On a desktop the blog is reached from the site menu in the top bar, not from the rail.
  const hasBlocks = formatBlockTypes(format)?.length !== 0;
  const tabs = SIDEBAR_TABS.filter(
    (t) =>
      (!isForm || (t.id !== 'sprachen' && t.id !== 'blog')) &&
      (hasBlocks || t.id !== 'bausteine') &&
      (hasChat || t.id !== 'chat') &&
      (hasLanguages || t.id !== 'sprachen') &&
      (t.id !== 'blog' || (handle !== undefined && isMobile && (hasBlog || blogOpen)))
  );
  const onTabClick = (id: SidebarTabId) => {
    // One menu at a time: a tab replaces the layers.
    if (menu === 'order') setMenu(null);
    if (handle === undefined) {
      openTab(tab === id ? null : id);
      return;
    }
    if (id === 'blog') {
      openTab(null);
      void navigate(paths.blog(handle));
    } else if (blogOpen) {
      openTab(id);
      void navigate(paths.site(handle));
    } else {
      openTab(tab === id ? null : id);
    }
  };
  // A block is selected: its tools take the bar's place (`PhoneToolbar`).
  if (isMobile && toolsOpen && !blogOpen) return null;
  if (!isMobile && !DESKTOP_RAIL) {
    if (!hasChat || tab === 'chat') return null;
    return <ChatLauncher onClick={() => onTabClick('chat')} />;
  }
  return (
    <Popover open={layersOpen} onOpenChange={(open) => !open && setMenu(null)}>
      <PopoverAnchor virtualRef={navRef} />
      <SiteTabBar<SidebarTabId>
        tabs={tabs}
        activeTab={blogOpen ? 'blog' : tab}
        onTabClick={onTabClick}
        ariaLabel="Bereiche der Website"
        navRef={navRef}
        docked={sheetOpen}
        minimized={previewScrolled && !layersOpen}
        extra={
          showLayers
            ? {
                icon: FiList,
                label: 'Ebenen',
                ariaLabel: 'Ebenen',
                expanded: layersOpen,
                onClick: () => setMenu(layersOpen ? null : 'order'),
              }
            : null
        }
      />
      {layersOpen && (
        <PopoverContent
          side="top"
          sideOffset={12}
          aria-label="Ebenen"
          className="max-h-[min(70vh,560px)] w-[420px] max-w-[calc(100vw-24px)] overflow-y-auto rounded-2xl p-3"
          onInteractOutside={(event) => {
            if (keepOpenFor(event.target) || navRef.current?.contains(event.target as Node))
              event.preventDefault();
          }}
        >
          <LayersMenu />
        </PopoverContent>
      )}
    </Popover>
  );
}

/**
 * The panel beside the rail (a sheet on a phone): a rail tab, or the form of the block selected
 * on the page. Opening one closes the other (`editorStore`).
 */
export function SiteSidebarPanel() {
  const tab = useEditorStore((s) => s.sidebarTab);
  const elementPanel = useEditorStore((s) => s.elementPanel);
  const settingsTitle = useEditorStore((s) => s.settingsTitle);
  const selection = useEditorStore((s) => s.selection);
  const openTab = useEditorStore((s) => s.openSidebarTab);
  const openElementPanel = useEditorStore((s) => s.openElementPanel);
  const select = useEditorStore((s) => s.select);
  const blockType = useDraft((d) =>
    selection ? (siteBlocksOf(d.pages).find((b) => b.id === selection.blockId)?.type ?? null) : null
  );

  // A selected block that is gone (deleted here, from the toolbar or by someone else) leaves
  // no selection behind: the toolbar would anchor to nothing and the form would stay empty.
  const selectionGone = selection !== null && blockType === null;
  useEffect(() => {
    if (selectionGone) select(null);
  }, [selectionGone, select]);

  // Back from Mollie or from the renewal notice (`?domain=…`): straight to the domain settings.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).has('domain')) openTab('einstellungen');
  }, [openTab]);

  const onAdded = useAddedBlock();
  const selectedBlockId = selection?.blockId ?? null;

  const isMobile = useIsCanvasMobile();
  const close = () => {
    openTab(null);
    openElementPanel(null);
  };
  // The phone sheet and the heading row above title the panel; its own first heading would repeat it.
  const ownHeading = DESKTOP_RAIL
    ? 'max-canvas-mobile:[&_.section-heading]:hidden'
    : '[&_.section-heading]:hidden';
  let title: string | undefined;
  let content: ReactNode = null;
  // Without the rail the picker is a popover at the „+“ (`BlockPicker`), not a panel.
  const isPopover = tab === 'bausteine' && !isMobile && !DESKTOP_RAIL;
  if (isPopover) {
    content = null;
  } else if (tab !== null) {
    title =
      (tab === 'einstellungen' ? settingsTitle : null) ??
      SIDEBAR_TABS.find((t) => t.id === tab)?.label;
    content = {
      chat: <SiteAssistantTab />,
      blog: null,
      bausteine: <BlocksPanel selectedBlockId={selectedBlockId} onAdded={onAdded} />,
      sprachen: <LanguageSettings />,
      einstellungen: <SettingsPanel />,
    }[tab];
  } else if (elementPanel !== null && selection !== null && blockType !== null) {
    title = elementPanel === 'image' ? 'Bild' : SITE_BLOCK_UI[blockType].label;
    content = <SelectionForm selection={selection} panel={elementPanel} />;
  }

  return (
    <SidebarPanel isOpen={content !== null} title={title} onClose={close}>
      {!isMobile && !DESKTOP_RAIL && title && (
        // Without the rail no tab closes the panel again: its own heading row does.
        <div className="flex shrink-0 items-center justify-between gap-xs border-b border-grey-200 py-xs pr-xs pl-md dark:border-grey-700">
          <h2 className="m-0 truncate text-base font-semibold text-grey-900 dark:text-grey-50">
            {title}
          </h2>
          <button
            type="button"
            onClick={close}
            aria-label={`${title} schließen`}
            title="Schließen"
            className="flex size-9 shrink-0 items-center justify-center rounded-full text-grey-600 hover:bg-grey-100 hover:text-grey-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 dark:text-grey-300 dark:hover:bg-grey-800 dark:hover:text-grey-50"
          >
            <FiX aria-hidden="true" size={20} />
          </button>
        </div>
      )}
      {/* `.section-editor-panel`: focus inside keeps the field highlight (useFieldRegistry). */}
      <div
        className={
          tab === 'chat'
            ? // The chat fills the panel, so its composer sits at the bottom like in Docs.
              'section-editor-panel flex min-h-0 flex-1 flex-col'
            : tab === 'einstellungen' && elementPanel === null
              ? // The settings' grey ground reaches the bottom of the panel.
                cn('section-editor-panel flex flex-1 flex-col', ownHeading)
              : cn('section-editor-panel', ownHeading)
        }
      >
        {content}
      </div>
    </SidebarPanel>
  );
}

/**
 * The chat on a desktop without the rail: a round glass button at the bottom left of the
 * preview, beside an open panel. It opens the chat panel and steps aside while the chat is open
 * (the panel closes it).
 */
function ChatLauncher({ onClick }: { onClick: () => void }) {
  const chat = SIDEBAR_TABS[0];
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={chat.ariaLabel}
      aria-expanded={false}
      aria-controls={SIDEBAR_PANEL_ID}
      title={chat.ariaLabel}
      data-suppress-feedback-launcher=""
      className={cn(
        'absolute bottom-6 left-[calc(var(--canvas-panel-width,0px)+24px)] z-[110] flex size-14 cursor-pointer items-center justify-center rounded-full text-[var(--editor-active-fg)] transition-[transform,left] duration-150 hover:scale-105 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 motion-reduce:transition-none',
        GLASS
      )}
    >
      <chat.icon size={24} aria-hidden="true" />
    </button>
  );
}
