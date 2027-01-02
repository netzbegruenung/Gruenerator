/**
 * Curated catalog of the tools a user searches for by name, each with synonyms
 * so "video" or "untertitel" finds Untertitel, "ocr" finds the Scanner, etc. Many of
 * these have no sidebar entry, so the nav-derived index alone would never
 * surface them.
 *
 * LITERAL MIRROR of the `search` blocks in config/toolRegistry.ts — edit tools
 * THERE first. The docs generators AST-parse this file and require a plain
 * array literal, so CATALOG cannot be derived at runtime; `satisfies` pins the
 * ids to the registry and toolRegistry.vitest.ts asserts the entries deep-equal
 * the registry-derived catalog.
 */
import {
  isChannelVisibleIn,
  isToolOfferedIn,
  type InstanceChannel,
} from '@gruenerator/shared/instances';

import { getIcon } from '../../config/icons';
import { CURRENT_INSTANCE } from '../../config/instance';
import { CURRENT_PRODUCT, servesPath } from '../../config/product';

import type { IconType } from '../../config/icons';
import type { ToolSearchId } from '../../config/toolRegistry';

import { PiGlobe } from '@/config/shellIcons.generated';

export interface ToolCatalogEntry {
  id: string;
  title: string;
  subtitle: string | null;
  path: string;
  icon?: IconType | null;
  keywords: string[];
  channel?: InstanceChannel;
}

const nav = (name: string): IconType | null => getIcon('navigation', name) ?? null;

type RegisteredEntry = ToolCatalogEntry & { id: ToolSearchId };

/**
 * The full mirror, before any instance filtering. Exported so the lockstep test
 * can compare the literal against the registry — comparing the filtered view
 * would silently pass whenever an entry is merely hidden on the test's instance.
 */
export const CATALOG: ToolCatalogEntry[] = [
  {
    id: 'tool-reel',
    title: 'Untertitel',
    subtitle: 'Social-Clips untertiteln',
    path: '/studio/video',
    icon: nav('reel'),
    keywords: ['reel', 'video', 'untertitel', 'subtitle', 'clip', 'social', 'tiktok', 'story'],
  },
  {
    id: 'tool-videoeditor',
    title: 'Video-Editor',
    subtitle: 'Videos schneiden, Text & Musik',
    path: '/studio/videoeditor',
    icon: nav('videoEditor'),
    keywords: ['video editor', 'video', 'editor', 'schneiden', 'timeline', 'reel', 'musik', 'clip'],
  },
  {
    id: 'tool-ki-schnitt',
    title: 'KI-Schnitt',
    subtitle: 'Aus Rohvideos einen fertigen Clip schneiden lassen',
    path: '/studio/ki-schnitt',
    icon: nav('kiSchnitt'),
    keywords: ['ki-schnitt', 'ki schnitt', 'schnitt', 'schneiden', 'rohvideo', 'reel', 'video'],
  },
  {
    id: 'tool-parteitage',
    title: 'Parteitage',
    subtitle: 'Reden vom Parteitag untertiteln und schneiden',
    path: '/parteitage',
    icon: nav('reel'),
    keywords: ['parteitag', 'ldk', 'bdk', 'rede', 'reel'],
  },
  {
    id: 'tool-studio',
    title: 'Workplace',
    subtitle: 'Sharepics, Dokumente, Tabellen, Boards & Videos',
    path: '/workplace',
    icon: nav('workplace'),
    keywords: [
      'workplace',
      'studio',
      'sharepic',
      'bild',
      'grafik',
      'design',
      'poster',
      'kachel',
      'office',
      'docs',
      'dokumente',
      'dokument',
      'text',
      'schreiben',
      'brief',
      'antrag',
      'boards',
      'board',
      'kanban',
      'planen',
      'aufgaben',
      'todo',
      'tabellen',
      'tabelle',
      'sheet',
      'excel',
      'kalkulation',
      'budget',
      'daten',
      'praesentationen',
      'praesentation',
      'praesi',
      'folien',
      'slides',
      'vortrag',
      'pitch',
      'deck',
    ],
  },
  {
    id: 'tool-imagine',
    title: 'KI-Bild erstellen',
    subtitle: 'Bilder mit KI im Chat erstellen & bearbeiten',
    path: '/chat',
    icon: nav('messenger'),
    keywords: ['imagine', 'ki-bild', 'bild', 'image', 'foto', 'generieren', 'flux', 'ai', 'editor'],
  },
  {
    id: 'tool-profilbild',
    title: 'Profilbild',
    subtitle: 'Profilbild freistellen und Hintergrund wechseln',
    path: '/studio/profilbild',
    icon: nav('profilbild'),
    keywords: ['profilbild', 'profil', 'portrait', 'avatar', 'foto', 'hintergrund', 'freistellen'],
  },
  {
    id: 'tool-sticker',
    title: 'Sticker & Hintergründe',
    subtitle: 'Sticker und Hintergründe erstellen, teilen und entdecken',
    path: '/studio/sticker',
    icon: nav('sticker'),
    keywords: ['sticker', 'aufkleber', 'hintergrund', 'profilbild', 'wahlkampf'],
  },
  {
    id: 'tool-mediathek',
    title: 'Mediathek',
    subtitle: 'Alle deine Bilder, Sharepics, KI-Bilder, Videos und Audios',
    path: '/workplace',
    icon: nav('mediathek'),
    keywords: [
      'mediathek',
      'medien',
      'bilder',
      'videos',
      'audio',
      'uploads',
      'hochladen',
      'galerie',
    ],
  },
  {
    id: 'tool-scanner',
    title: 'Scanner',
    subtitle: 'Fotos & Scans in Text umwandeln',
    path: '/scanner',
    icon: nav('scanner'),
    keywords: ['scanner', 'scan', 'ocr', 'text', 'digitalisieren', 'foto', 'dokument'],
  },
  {
    id: 'tool-transkription',
    title: 'Transkription',
    subtitle: 'Audio mit KI verschriftlichen',
    path: '/transkription',
    icon: nav('transkription'),
    keywords: [
      'transkription',
      'transkript',
      'audio',
      'meeting',
      'interview',
      'whisper',
      'sprache',
    ],
  },
  {
    id: 'tool-meetings',
    title: 'Termine',
    subtitle: 'Meetings aufnehmen, Termine finden und Reisekosten abrechnen',
    path: '/meetings',
    icon: nav('meetings'),
    keywords: [
      'kalender',
      'termine',
      'meeting',
      'sitzung',
      'aufnahme',
      'aufnehmen',
      'mitschrift',
      'protokoll',
      'reisekosten',
      'fahrtkosten',
      'abrechnung',
    ],
  },
  {
    id: 'tool-kalender',
    title: 'Kalender',
    subtitle: 'Termine, Fristen und Aufgaben auf einen Blick',
    path: '/meetings/kalender',
    icon: nav('meetings'),
    keywords: ['kalender', 'termin', 'termine', 'frist', 'ics', 'abonnieren'],
  },
  {
    id: 'tool-terminumfragen',
    title: 'Terminumfragen',
    subtitle: 'Termine vorschlagen und herausfinden, wann alle können',
    path: '/meetings/termine',
    icon: nav('terminumfragen'),
    keywords: [
      'terminumfrage',
      'grudel',
      'termin',
      'termine',
      'umfrage',
      'terminfindung',
      'nuudel',
      'doodle',
    ],
  },
  {
    id: 'tool-mail-eingang',
    title: 'Mail-Eingang',
    subtitle: 'Weitergeleitete Mails im Grünerator lesen',
    path: '/mail-eingang',
    icon: nav('mailEingang'),
    keywords: ['mail-eingang', 'mail', 'e-mail', 'email', 'weiterleiten', 'eingang'],
  },
  {
    id: 'tool-voice',
    title: 'Grünerator Voice',
    subtitle: 'Anrufbeantworter, Vorlesefassung & Audiodeskription',
    path: '/voice',
    icon: nav('voice'),
    keywords: [
      'voice',
      'vertonen',
      'sprachausgabe',
      'stimme',
      'audio',
      'vorlesen',
      'anrufbeantworter',
      'mailbox',
      'ansage',
      'audiodeskription',
      'vorlesefassung',
      'tts',
    ],
  },
  {
    id: 'tool-zeichenzaehler',
    title: 'Zeichenzähler',
    subtitle: 'Zeichen, Wörter & Social-Limits zählen',
    path: '/zeichenzaehler',
    icon: nav('zeichenzaehler'),
    keywords: ['zeichenzaehler', 'zeichen', 'woerter', 'counter', 'limit', 'laenge'],
  },
  {
    id: 'tool-uebersetzer',
    title: 'Übersetzer',
    subtitle: 'Texte & Dokumente mit DeepL übersetzen',
    path: '/uebersetzer',
    icon: nav('uebersetzer'),
    keywords: ['uebersetzer', 'uebersetzen', 'translate', 'deepl', 'sprache', 'englisch'],
  },
  {
    id: 'tool-vorlagen',
    title: 'Vorlagen',
    subtitle: 'Fertige Sharepic- und Design-Vorlagen',
    path: '/vorlagen',
    icon: nav('vorlagen'),
    keywords: ['vorlagen', 'vorlage', 'template', 'design', 'sharepic'],
  },
  {
    id: 'tool-notebooks',
    title: 'Notebooks',
    subtitle: 'Wissensmanagement & Recherche',
    path: '/marktplatz?art=notebooks',
    icon: nav('notebooks'),
    keywords: ['notebooks', 'notebook', 'wissen', 'recherche', 'dokumente'],
  },
  {
    id: 'tool-chat',
    title: 'Chat',
    subtitle: 'KI-Assistent',
    path: '/chat',
    icon: nav('messenger'),
    keywords: ['chat', 'assistent', 'ki', 'gpt', 'frage'],
  },
  {
    id: 'tool-suche',
    title: 'Websuche',
    subtitle: 'Recherche im Netz',
    path: '/suche',
    icon: nav('suche'),
    keywords: ['suche', 'websuche', 'recherche', 'search', 'internet'],
  },
  {
    id: 'tool-agentura',
    title: 'Grüneratoren',
    subtitle: 'Deine Agents, Rezepte und Aufgaben',
    path: '/grueneratoren',
    icon: nav('desk'),
    keywords: ['agent', 'agenten', 'grünerator', 'grueneratoren', 'skills', 'ki'],
  },
  {
    id: 'tool-marktplatz',
    title: 'Marktplatz',
    subtitle: 'Agents, Rezepte, Vorlagen und Sticker entdecken',
    path: '/marktplatz',
    icon: nav('marktplatz'),
    keywords: ['marktplatz', 'agentura', 'shop', 'entdecken', 'öffentlich', 'community'],
  },
  {
    id: 'tool-projekte',
    title: 'Projekte',
    subtitle: 'Chats & Inhalte bündeln, Zusammenarbeit im Team',
    path: '/projekte',
    icon: nav('projekte'),
    keywords: [
      'projekte',
      'projekt',
      'spaces',
      'space',
      'gruppen',
      'gruppe',
      'team',
      'organisation',
      'zusammenarbeit',
    ],
  },
  {
    id: 'tool-sites',
    title: 'Sites',
    subtitle: 'Eigene Website für Kandidat*innen erstellen',
    path: '/sites',
    icon: PiGlobe,
    keywords: ['sites', 'website', 'webseite', 'homepage', 'kandidatur', 'kandidat', 'seite'],
  },
] satisfies RegisteredEntry[];

export function getToolCatalog(): ToolCatalogEntry[] {
  return CATALOG.filter(
    (entry) =>
      isChannelVisibleIn(entry.channel, CURRENT_INSTANCE) &&
      isToolOfferedIn(entry.id, CURRENT_INSTANCE) &&
      servesPath(entry.path) &&
      // Served path (`/chat`), but the product's chat cannot draw pictures.
      (CURRENT_PRODUCT.chatTools === null || entry.id !== 'tool-imagine')
  );
}
