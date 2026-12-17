import '@ggraphic/editor-chrome/styles.css';

import { SidebarPanel, SidebarTabBar } from '@ggraphic/editor-chrome';
import { siteBlocksOf, type SiteRole } from '@gruenerator/contracts';
import { useEffect, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';

import { DesignPanel } from '../../components/editor/settings/DesignPanel';
import { SettingsPanel } from '../../components/editor/settings/SettingsPanel';
import { useDraft } from '../../draft/SiteDraftContext';
import { useSitesAssistant, useSitesPaths } from '../../SitesContext';
import { useEditorStore } from '../../stores/editorStore';
import { SiteAssistantTab } from '../assistant/SiteAssistant';
import { SITE_BLOCK_UI } from '../blockUi';
import { SelectionForm } from '../canvas/SelectionForm';

import { BlocksPanel } from './BlocksPanel';
import { PagePanel } from './PagePanel';
import { revealBlock } from './revealBlock';
import { SIDEBAR_TABS, type SidebarTabId } from './tabs';

/** Address, Impressum and domain are admin-only (the server refuses them otherwise). */
const ADMIN_ONLY_TABS: readonly SidebarTabId[] = ['einstellungen'];

/**
 * The rail's tab bar: a vertical rail on desktop, the bottom bar on a phone. „Blog“ is not a
 * panel but the blog workspace (`/sites/<handle>/blog`); from there every other tab leads back
 * to the page with its panel open.
 */
export function SiteSidebarTabs({
  role = 'admin',
  handle,
  blogOpen = false,
}: {
  role?: SiteRole;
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
  const tabs = SIDEBAR_TABS.filter(
    (t) =>
      (hasChat || t.id !== 'chat') &&
      (handle !== undefined || t.id !== 'blog') &&
      (role === 'admin' || !ADMIN_ONLY_TABS.includes(t.id))
  );
  const onTabClick = (id: SidebarTabId) => {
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
    <SidebarTabBar<SidebarTabId>
      tabs={tabs}
      activeTab={blogOpen ? 'blog' : tab}
      onTabClick={onTabClick}
      ariaLabel="Bereiche der Website"
    />
  );
}

/**
 * The panel beside the rail (a sheet on a phone): a rail tab, or the form of the block selected
 * on the page. Opening one closes the other (`editorStore`).
 */
export function SiteSidebarPanel({ handle }: { handle?: string }) {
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
      seite: (
        <PagePanel selectedBlockId={selectedBlockId} onSelectBlock={selectBlock} handle={handle} />
      ),
      design: <DesignPanel />,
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
            : 'section-editor-panel max-canvas-mobile:[&_.section-heading]:hidden'
        }
      >
        {content}
      </div>
    </SidebarPanel>
  );
}
