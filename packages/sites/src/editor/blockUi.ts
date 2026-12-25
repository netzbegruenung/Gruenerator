import { type SiteBlockType } from '@gruenerator/contracts';
import { type IconType } from 'react-icons';
import {
  FiAlignLeft,
  FiAtSign,
  FiAward,
  FiCheckSquare,
  FiFileText,
  FiFlag,
  FiGrid,
  FiHelpCircle,
  FiImage,
  FiInstagram,
  FiMail,
  FiMessageCircle,
  FiMessageSquare,
  FiUser,
  FiZap,
} from 'react-icons/fi';

/** How the editor names and shows each block type; the one list the sidebar and toolbar read. */
export const SITE_BLOCK_UI: Record<
  SiteBlockType,
  { label: string; description: string; icon: IconType }
> = {
  hero: { label: 'Kopfbereich', description: 'Name, Spruch und Porträt ganz oben', icon: FiUser },
  about: { label: 'Über mich', description: 'Ein Text über dich', icon: FiAtSign },
  text: {
    label: 'Textabschnitt',
    description: 'Fließtext, Überschrift und Einleitung nach Wunsch',
    icon: FiAlignLeft,
  },
  quote: { label: 'Zitat', description: 'Ein Satz, der hängen bleibt', icon: FiMessageSquare },
  heroImage: {
    label: 'Hero-Bild',
    description: 'Ein großes Bild mit Botschaft',
    icon: FiImage,
  },
  themes: { label: 'Themen', description: 'Bis zu sechs Themen mit Bild und Text', icon: FiGrid },
  highlights: {
    label: 'Kernpunkte',
    description: 'Drei bis fünf Aussagen auf einen Blick',
    icon: FiCheckSquare,
  },
  milestones: {
    label: 'Erfolge',
    description: 'Eine nummerierte Liste mit Erklärung',
    icon: FiAward,
  },
  faq: {
    label: 'Fragen und Antworten',
    description: 'Ausklappbare Fragen',
    icon: FiHelpCircle,
  },
  actions: {
    label: 'Aktionen',
    description: 'Kacheln, die zum Mitmachen einladen',
    icon: FiFlag,
  },
  chat: {
    label: 'Chat',
    description: 'Ein Knopf, der deinen Chatbot öffnet',
    icon: FiMessageCircle,
  },
  callout: {
    label: 'Aufruf-Band',
    description: 'Eine Zeile, ein Satz, ein Knopf',
    icon: FiZap,
  },
  posts: {
    label: 'Neueste Artikel',
    description: 'Die letzten Artikel aus deinem Blog',
    icon: FiFileText,
  },
  socialFeed: {
    label: 'Instagram',
    description: 'Deine letzten Instagram-Beiträge',
    icon: FiInstagram,
  },
  contact: { label: 'Kontakt', description: 'E-Mail, Telefon und Netzwerke', icon: FiMail },
};
