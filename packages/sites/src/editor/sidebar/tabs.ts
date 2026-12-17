import { type IconType } from 'react-icons';
import {
  FiDroplet,
  FiFileText,
  FiLayers,
  FiMessageCircle,
  FiPlusSquare,
  FiSettings,
} from 'react-icons/fi';

/** The rail's tabs, in rail order. */
export const SIDEBAR_TABS = [
  // KI-Seitenleiste; only when the host hands in a chat (`SitesProvider.assistant`).
  { id: 'chat', label: 'Chat', ariaLabel: 'Website per Chat bauen', icon: FiMessageCircle },
  { id: 'bausteine', label: 'Bausteine', ariaLabel: 'Bausteine hinzufügen', icon: FiPlusSquare },
  // Not a panel: the blog is a workspace of its own (`/sites/<handle>/blog`); the rail stays.
  { id: 'blog', label: 'Blog', ariaLabel: 'Blog', icon: FiFileText },
  { id: 'seite', label: 'Seite', ariaLabel: 'Seite ordnen', icon: FiLayers },
  { id: 'design', label: 'Design', ariaLabel: 'Design', icon: FiDroplet },
  { id: 'einstellungen', label: 'Einstellungen', ariaLabel: 'Einstellungen', icon: FiSettings },
] as const satisfies readonly { id: string; label: string; ariaLabel: string; icon: IconType }[];

export type SidebarTabId = (typeof SIDEBAR_TABS)[number]['id'];
