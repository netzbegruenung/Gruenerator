import { isToolOfferedIn, type InstanceId } from '@gruenerator/shared/instances';

import { SYSTEM_NOTEBOOKS } from '../features/notebook/config/notebooksConfig';

import { CURRENT_INSTANCE } from './instance';
import { CURRENT_PRODUCT, servesPath } from './product';
import { PiHandHeart, PiWrench } from './shellIcons.generated';
import {
  FIXED_RAIL_IDS,
  favouriteToolItems,
  gridFavouriteItems,
  legacyFavouriteItems,
  menuFavouriteItems,
  toolLink,
} from './toolRegistry';

import type { IconType } from './icons';

export interface FavouriteItemConfig {
  id: string;
  title: string;
  path: string;
  icon: IconType;
}

// All tool data derives from config/toolRegistry.ts — edit tools there.

// The visible default set; its order feeds the global-search feature index.
const TOOL_ITEMS: FavouriteItemConfig[] = favouriteToolItems();

// Resolution-only entries for pinned favourites persisted under old tool ids —
// see LEGACY_FAVOURITE_ITEMS / LEGACY_TOOL_ID_ALIASES in the registry.
const LEGACY_TOOL_ITEMS: FavouriteItemConfig[] = legacyFavouriteItems();

const NOTEBOOK_ITEMS: FavouriteItemConfig[] =
  CURRENT_PRODUCT.systemCollections === 'none'
    ? []
    : SYSTEM_NOTEBOOKS.map((nb) => ({
        id: nb.id,
        title: nb.title,
        path: nb.path,
        icon: nb.icon,
      }));

// Workplace "Tools" tiles are favouritable straight from the grid, dropdown-card
// tools from within the menu. Only id/title/path/icon are needed to resolve a
// pinned favourite in the sidebar, and only internal-route tools qualify
// (external-link tiles can't be pinned).
const WORKPLACE_TOOL_ITEMS: FavouriteItemConfig[] = gridFavouriteItems();
const MENU_TOOL_ITEMS: FavouriteItemConfig[] = menuFavouriteItems();

// Pages that are neither a favourite tool nor a tile: the Briefing and the
// admin area (both rows of the „Mehr“ menu), plus the Grüneratoren overview and
// Sites, which left that menu but may still be pinned. A starred row must resolve here.
const grueneratoren = toolLink('agents');
const sites = toolLink('sites');
const MORE_ONLY_ITEMS: FavouriteItemConfig[] = [
  {
    id: grueneratoren.id,
    title: grueneratoren.title,
    path: grueneratoren.path ?? '/grueneratoren',
    icon: grueneratoren.icon,
  },
  { id: sites.id, title: sites.title, path: sites.path ?? '/sites', icon: sites.icon },
  // Die Id `briefing` ist älter als der Name: angeheftete Einträge hängen daran.
  { id: 'briefing', title: 'Friends', path: '/friends', icon: PiHandHeart },
  { id: 'admin', title: 'Admin', path: '/admin', icon: PiWrench },
];

const FAVOURITE_ITEMS: FavouriteItemConfig[] = [...TOOL_ITEMS, ...NOTEBOOK_ITEMS];

const FAVOURITE_ITEMS_MAP = new Map(
  [
    ...FAVOURITE_ITEMS,
    ...LEGACY_TOOL_ITEMS,
    ...WORKPLACE_TOOL_ITEMS,
    ...MENU_TOOL_ITEMS,
    ...MORE_ONLY_ITEMS,
  ].map((item) => [item.id, item])
);

/**
 * The sidebar's „Mehr“ menu: the Marktplatz, Friends and, for instance admins,
 * the admin area. Workplace and Projekte are not in it: they always stand in
 * the rail (`getFixedRailItems`). Notebooks and the Grüneratoren overview are
 * reached through the Marktplatz. Starring a row puts it into the rail, exactly
 * like the star on a tile — it is the same favourites list.
 */
const MORE_MENU_IDS = ['marktplatz', 'briefing', 'admin'] as const;

// A pin made before an instance hid its tool (e.g. bgst hiding Vorlagen/Reels
// after a user already starred it) must stop resolving too — "hidden" means
// gone from the sidebar as well, not just the tile grids.
//
// `instance` defaults to CURRENT_INSTANCE for every real call site; the param
// exists so tests can exercise the bgst branch — CURRENT_INSTANCE itself always
// resolves to 'production' in the vitest/node lane (no window/VITE_INSTANCE_ID).
export const getFavouriteItemsById = (
  ids: string[],
  instance: InstanceId = CURRENT_INSTANCE
): FavouriteItemConfig[] => {
  return ids
    .map((id) => FAVOURITE_ITEMS_MAP.get(id))
    .filter(Boolean)
    .filter(
      (item) => isToolOfferedIn(item!.id, instance) && servesPath(item!.path)
    ) as FavouriteItemConfig[];
};

/** Workplace and Projekte: always in the rail, without a star. */
export const getFixedRailItems = (instance: InstanceId = CURRENT_INSTANCE): FavouriteItemConfig[] =>
  getFavouriteItemsById([...FIXED_RAIL_IDS], instance);

export const getMoreMenuItems = (
  { isAdmin }: { isAdmin: boolean },
  instance: InstanceId = CURRENT_INSTANCE
): FavouriteItemConfig[] =>
  getFavouriteItemsById(
    MORE_MENU_IDS.filter((id) => id !== 'admin' || isAdmin),
    instance
  );

export const isFavouritableItem = (id: string): boolean => FAVOURITE_ITEMS_MAP.has(id);

export default FAVOURITE_ITEMS;
