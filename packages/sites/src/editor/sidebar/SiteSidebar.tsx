import '@ggraphic/editor-chrome/styles.css';

import { SidebarPanel, useIsCanvasMobile } from '@ggraphic/editor-chrome';
import { siteBlocksOf } from '@gruenerator/contracts';
import { Popover, PopoverAnchor, PopoverContent } from '@gruenerator/ui';
import { useEffect, useRef, type ReactNode } from 'react';
import { FiList } from 'react-icons/fi';
import { useNavigate } from 'react-router-dom';

import { SettingsPanel } from '../../components/editor/settings/SettingsPanel';
import { useDraft } from '../../draft/SiteDraftContext';
import { useSitesAssistant, useSitesPaths } from '../../SitesContext';
import { useEditorPrefs } from '../../stores/editorPrefsStore';
import { useEditorStore } from '../../stores/editorStore';
import { SiteAssistantTab } from '../assistant/SiteAssistant';
import { SITE_BLOCK_UI } from '../blockUi';
import { SelectionForm } from '../canvas/SelectionForm';
import { LayersMenu, keepOpenFor } from '../floating/LayersMenu';

import { BlocksPanel } from './BlocksPanel';
import { revealBlock } from './revealBlock';
import { SiteTabBar } from './SiteTabBar';
import { SIDEBAR_TABS, type SidebarTabId } from './tabs';

/**
 * The rail's tab bar: a vertical rail on desktop, a floating bar over the preview on a phone
 * (with the layers entry when switched on in Einstellungen). „Blog“ is not a
 * panel but the blog workspace (`/sites/<handle>/blog`); from there every other tab leads back
 * to the page with its panel open.
 */
export function SiteSidebarTabs({
  handle,
  blogOpen = false,
}: {
  /** The site's address; without it there is no blog tab (tests, previews). */
  handle?: string;
  /** The blog workspace is shown: its tab is the active one. */
  blogOpen?: boolean;
}) {
  const tab = useEditorStore((s) => s.sidebarTab);
  const openTab = useEditorStore((s) => s.openSidebarTab);
  const hasChat = useSitesAssistant() !== null;
  const paths = useSitesPaths();
  const navigate = useNavigate();
  const isMobile = useIsCanvasMobile();
  const layersOn = useEditorPrefs((s) => s.layers);
  const menu = useEditorStore((s) => s.dockMenu);
  const setMenu = useEditorStore((s) => s.openDockMenu);
  // A sheet open: the floating bar docks under it instead of covering its bottom.
  const sheetOpen = useEditorStore((s) => s.sidebarTab !== null || s.elementPanel !== null);
  // Outside the blog, where the page preview scrolls.
  const previewScrolled = useEditorStore((s) => s.previewScrolled) && !blogOpen;
  const navRef = useRef<HTMLElement>(null);
  // The layers belong to the page editor, not to the blog workspace.
  const showLayers = isMobile && layersOn && handle !== undefined && !blogOpen;
  const layersOpen = showLayers && menu === 'order';
  // On a desktop the blog is reached from the site menu in the top bar, not from the rail.
  const tabs = SIDEBAR_TABS.filter(
    (t) => (hasChat || t.id !== 'chat') && (t.id !== 'blog' || (handle !== undefined && isMobile))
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

  const selectBlock = (blockId: string) => {
    select({ blockId, itemId: null, path: null });
    revealBlock(blockId);
  };
  const selectedBlockId = selection?.blockId ?? null;

  let title: string | undefined;
  let content: ReactNode = null;
  if (tab !== null) {
    title = SIDEBAR_TABS.find((t) => t.id === tab)?.label;
    content = {
      chat: <SiteAssistantTab />,
      blog: null,
      bausteine: (
        <BlocksPanel
          selectedBlockId={selectedBlockId}
          onAdded={(blockId) => {
            selectBlock(blockId);
            openElementPanel('details');
          }}
        />
      ),
      einstellungen: <SettingsPanel />,
    }[tab];
  } else if (elementPanel !== null && selection !== null && blockType !== null) {
    title = elementPanel === 'image' ? 'Bild' : SITE_BLOCK_UI[blockType].label;
    content = <SelectionForm selection={selection} panel={elementPanel} />;
  }

  return (
    <SidebarPanel
      isOpen={content !== null}
      title={title}
      onClose={() => {
        openTab(null);
        openElementPanel(null);
      }}
    >
      {/* `.section-editor-panel`: focus inside keeps the field highlight (useFieldRegistry). */}
      {/* On a phone the sheet titles itself; the panel's own first heading would repeat it. */}
      <div
        className={
          tab === 'chat'
            ? // The chat fills the panel, so its composer sits at the bottom like in Docs.
              'section-editor-panel flex min-h-0 flex-1 flex-col'
            : tab === 'einstellungen' && elementPanel === null
              ? // The settings' grey ground reaches the bottom of the panel.
                'section-editor-panel flex flex-1 flex-col max-canvas-mobile:[&_.section-heading]:hidden'
              : 'section-editor-panel max-canvas-mobile:[&_.section-heading]:hidden'
        }
      >
        {content}
      </div>
    </SidebarPanel>
  );
}
