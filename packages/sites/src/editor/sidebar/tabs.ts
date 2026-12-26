import { type IconType } from 'react-icons';
import { FiFileText, FiGlobe, FiMessageCircle, FiPlusSquare, FiSettings } from 'react-icons/fi';

/** The rail's tabs, in rail order. */
export const SIDEBAR_TABS = [
  // KI-Seitenleiste; only when the host hands in a chat (`SitesProvider.assistant`).
  { id: 'chat', label: 'Chat', ariaLabel: 'Website per Chat bauen', icon: FiMessageCircle },
  { id: 'bausteine', label: 'Bausteine', ariaLabel: 'Bausteine hinzufügen', icon: FiPlusSquare },
  // Not a panel: the blog is a workspace of its own (`/sites/<handle>/blog`); the rail stays.
  { id: 'blog', label: 'Blog', ariaLabel: 'Blog', icon: FiFileText },
  // Only while an admin has switched languages on in the settings.
  { id: 'sprachen', label: 'Sprachen', ariaLabel: 'Sprachen', icon: FiGlobe },
  { id: 'einstellungen', label: 'Einstellungen', ariaLabel: 'Einstellungen', icon: FiSettings },
] as const satisfies readonly { id: string; label: string; ariaLabel: string; icon: IconType }[];

export type SidebarTabId = (typeof SIDEBAR_TABS)[number]['id'];

/**
 * The rail on a desktop. Switched off for now (12/2026): the chat is a floating button, blocks
 * come from the „+“ on the page, blog and settings from the site menu in the top bar. `true`
 * brings the rail back unchanged; on a phone the tab bar stays either way.
 */
export const DESKTOP_RAIL = false;
