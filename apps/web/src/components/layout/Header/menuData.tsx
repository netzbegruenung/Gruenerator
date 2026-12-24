import { type StartPage } from '@gruenerator/contracts';

import { getIcon, getIconById as getIconFromRegistry } from '../../../config/icons';
import { IS_GRUENERATOR, servesPath } from '../../../config/product';
import { START_PATH, startTabPath } from '../../../utils/startpage';

import type { BadgeType } from '../../common/StatusBadge';
import type { JSX, ComponentType } from 'react';
import type { IconType } from 'react-icons';

import { PiGlobe, RiSpyLine } from '@/config/shellIcons.generated';

export interface MenuFlags {
  isAustrian?: boolean;
  canSeeSites?: boolean;
  canSeeMeetings?: boolean;
  /** The start-page setting: its tab is the bare `/start`, the other one `/start/<tab>`. */
  home?: StartPage;
  /** The one-page start layout: Start takes the Grünerator mark, Chat has no entry. */
  combined?: boolean;
}

// Menu item type definition
export interface MenuItemType {
  id: string;
  path?: string;
  title: string;
  description: string;
  icon?: IconType | ComponentType | null;
  hasSubmenu?: boolean;
  items?: MenuItemType[];
  badge?: BadgeType;
  activePaths?: string[];
  /** Exact-match highlights (no prefix logic) — for parent entries whose
   * subpaths belong to sibling entries (e.g. /workplace vs. /workplace/wissen). */
  exactActivePaths?: string[];
  /**
   * Query-param requirements for the item to be considered active. Useful when
   * multiple sidebar entries share the same path (e.g. /chat?agent=X vs.
   * /chat?agent=Y) — without this, both would highlight on any /chat URL.
   */
  activeQuery?: Record<string, string>;
}

// Menu section type definition
export interface MenuSection {
  title: string;
  icon?: IconType | ComponentType;
  items: MenuItemType[];
}

// Direct menu items result type
export type DirectMenuItemsResult = Record<string, MenuItemType>;

/** The sidebar entry that opens the global search palette rather than a route. */
export const GLOBAL_SEARCH_ITEM_ID = 'globalSearch';

// Direkte Menüpunkte ohne Dropdown
export const getDirectMenuItems = ({
  canSeeSites = false,
  canSeeMeetings = false,
  home = 'chat',
  combined = false,
}: MenuFlags = {}): DirectMenuItemsResult => {
  const items: DirectMenuItemsResult = {};

  // Chat and Start are the two views of `/start` (formerly tabs at the top).
  // The start-page view also owns `/` and the bare `/start`.
  const homeAliases = (tab: StartPage) => (tab === home ? ['/', START_PATH] : []);
  items.startseite = {
    id: 'startseite',
    path: startTabPath('chat', home),
    title: 'Chat',
    description: 'Mit dem Grünerator chatten',
    icon: getIcon('navigation', 'home'),
    exactActivePaths: ['/start/chat', ...homeAliases('chat')],
  };

  items.workplace = {
    id: 'workplace',
    path: startTabPath('arbeiten', home),
    // Id `workplace` is F1 (pinned layouts); the page it opens is the Arbeiten tab
    // of /start. „Workplace" names /workplace since 12/2026, so this entry is „Start".
    title: 'Start',
    description: 'Begrüßung, Zuletzt & dein Office',
    icon: getIcon('navigation', combined ? 'home' : 'desk'),
    exactActivePaths: ['/start/arbeiten', ...homeAliases('arbeiten')],
  };

  // No `path`: the sidebar opens the global search palette instead of
  // navigating. Consumers that render nav targets (featureIndex)
  // already skip path-less entries.
  items.globalSearch = {
    id: GLOBAL_SEARCH_ITEM_ID,
    title: 'Suche',
    description: 'Alles durchsuchen',
    icon: getIcon('ui', 'search'),
  };

  items.grueneratoren = {
    id: 'grueneratoren',
    path: '/grueneratoren',
    title: 'Grüneratoren',
    description: 'Deine KI-Grüneratoren',
    icon: RiSpyLine,
    activePaths: ['/grueneratoren', '/agentura', '/agents'],
  };

  if (canSeeSites) {
    items.sites = {
      id: 'sites',
      path: '/sites',
      title: 'Sites',
      description: 'Kandidat*innen-Site-Builder',
      icon: PiGlobe,
      activePaths: ['/sites'],
    };
  }

  if (canSeeMeetings) {
    items.meetings = {
      id: 'meetings',
      path: '/meetings',
      title: 'Meetings',
      description: 'Gespräche aufnehmen und nachlesen',
      icon: getIcon('navigation', 'meetings'),
      activePaths: ['/meetings'],
    };
  }

  if (IS_GRUENERATOR) return items;

  // Other products serve neither `/start` nor `/marktplatz`, so their areas
  // need entries of their own. Whatever the product does not serve drops out.
  const areas: MenuItemType[] = [
    {
      id: 'chat',
      path: '/chat',
      title: 'Chat',
      description: 'Fragen stellen und Texte schreiben',
      icon: getIcon('navigation', 'messenger'),
      activePaths: ['/chat'],
    },
    {
      id: 'dokumente',
      path: '/docs',
      title: 'Dokumente',
      description: 'Dokumente, Tabellen und Boards',
      icon: getIcon('navigation', 'desk'),
      activePaths: ['/docs', '/office', '/document', '/boards'],
    },
    {
      id: 'notebooks',
      path: '/notebooks',
      title: 'Notebooks',
      description: 'Quellen sammeln und befragen',
      icon: getIcon('navigation', 'notebooks'),
      activePaths: ['/notebooks'],
    },
  ];
  return Object.fromEntries(
    [...areas, ...Object.values(items)]
      .filter((item) => !item.path || servesPath(item.path))
      .map((item) => [item.id, item])
  );
};

// Mobile-only Menüpunkte (nur im NavMenu angezeigt)
export const getMobileOnlyMenuItems = (): DirectMenuItemsResult => {
  return {};
};

// Footer links for sidebar bottom
export const getFooterLinks = (): MenuItemType[] =>
  FOOTER_LINKS.filter((link) => !link.path || servesPath(link.path));

const FOOTER_LINKS: MenuItemType[] = [
  {
    id: 'apps',
    path: '/apps',
    title: 'Apps',
    description: 'Der Grünerator fürs Handy',
  },
  {
    id: 'support',
    path: '/support',
    title: 'Support',
    description: '',
  },
];

// Gemeinsame Komponente für Menüeinträge
export interface MenuItemProps {
  item: {
    id?: string;
    path: string;
    title: string;
    description: string;
    icon?: IconType | ComponentType | null;
  };
}

export const handleMenuInteraction = (
  event: React.KeyboardEvent | React.MouseEvent,
  type: 'keydown' | 'click',
  callback: () => void
) => {
  if (
    type === 'click' ||
    (event as React.KeyboardEvent).key === 'Enter' ||
    (event as React.KeyboardEvent).key === ' '
  ) {
    event.preventDefault();
    callback();
  }
};

export const getIconById = (id: string) => {
  return getIconFromRegistry(id);
};

export const menuStyles = {
  menuItem: 'menu-item-content',
  icon: 'menu-item-icon',
  header: 'menu-item-header',
  title: 'menu-item-title',
  description: 'menu-item-description',
  dropdownContent: {
    base: 'header-dropdown-content',
    show: 'show',
  },
};

export const MenuItem = ({ item }: MenuItemProps): JSX.Element => (
  <div className="menu-item-content">
    <div className="menu-item-icon">{item.icon && <item.icon aria-hidden="true" />}</div>
    <div className="menu-item-header">
      <h4 className="menu-item-title">{item.title}</h4>
      <p className="menu-item-description">{item.description}</p>
    </div>
  </div>
);
