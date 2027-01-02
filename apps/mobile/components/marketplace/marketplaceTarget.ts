import { type MarketplaceItem } from '@gruenerator/contracts';
import { itemHref } from '@gruenerator/shared/marketplace';
import { type Href } from 'expo-router';

/** Where a tap on a Marktplatz card leads in the app. */
export type MarketplaceOpenTarget =
  | { type: 'route'; href: Href }
  | { type: 'url'; url: string }
  /** Sticker and Hintergründe have no page; a Vorlage without a link goes nowhere. */
  | { type: 'none' };

/**
 * The app's counterpart of `itemHref` (which names web paths): Agents and
 * Rezepte open their native detail pages, a Grünerator-Vorlage its web page in
 * the web viewer, an external Vorlage (Canva …) its own URL, a Notebook its
 * native page.
 */
export function marketplaceOpenTarget(item: MarketplaceItem): MarketplaceOpenTarget {
  switch (item.kind) {
    case 'agent':
      return {
        type: 'route',
        href: {
          pathname: '/(focused)/grueneratoren/agent/[slug]',
          params: { slug: item.agent.slug },
        },
      };
    case 'recipe':
      return {
        type: 'route',
        href: {
          pathname: '/(focused)/grueneratoren/rezept/[mention]',
          params: { mention: item.recipe.mention },
        },
      };
    case 'template': {
      const href = itemHref(item);
      if (!href) return { type: 'none' };
      return href.startsWith('/')
        ? {
            type: 'route',
            href: {
              pathname: '/(fullscreen)/web-viewer',
              params: { path: href, title: item.title },
            },
          }
        : { type: 'url', url: href };
    }
    case 'sticker':
    case 'background':
      return { type: 'none' };
    case 'notebook':
      return {
        type: 'route',
        href: { pathname: '/notebook/[id]', params: { id: item.ref, title: item.title } },
      };
  }
}
