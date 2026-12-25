import {
  type AdminStatsKind,
  type UserWorksDto,
  WRAPPED_EDITION,
  type WrappedChatTool,
  type WrappedFormat,
} from '@gruenerator/contracts';
import {
  BookOpen,
  Calculator,
  Clapperboard,
  FileText,
  Globe,
  Image,
  Landmark,
  type LucideIcon,
  Presentation,
  ScrollText,
  Search,
  Sparkles,
  Table,
} from 'lucide-react';

import { CAR_G_PER_PERSON_KM, formatCount } from '../../utils/usageFormat';

const MONTHS = [
  'Januar',
  'Februar',
  'März',
  'April',
  'Mai',
  'Juni',
  'Juli',
  'August',
  'September',
  'Oktober',
  'November',
  'Dezember',
];

/** "2026-03" -> "März". */
export function monthLabel(key: string): string {
  const month = Number(key.slice(5, 7));
  return MONTHS[month - 1] ?? key;
}

/** "2026-03" -> "Mär" (chart axis). */
export function monthShort(key: string): string {
  return monthLabel(key).slice(0, 3);
}

/** "2026-07-24" -> "24. Juli". */
export function dayLabel(iso: string): string {
  const [, month, day] = iso.split('-').map(Number);
  return month && day ? `${day}. ${MONTHS[month - 1]}` : iso;
}

/** "7. Dezember 2025". */
export function dateLabel(iso: string): string {
  return `${dayLabel(iso)} ${iso.slice(0, 4)}`;
}

/** "seit 11. August": every energy figure covers only this window. */
export const SINCE = `seit ${dayLabel(WRAPPED_EDITION.usageFrom)}`;

export const SINCE_NOTE = `Gemessen ${SINCE}, ab da wird die Nutzung erfasst.`;

export const YEAR_NOTE =
  'Chat-Nachrichten und Generator-Texte, Januar bis November. Gelöschtes fehlt.';

export const MADE_NOTE =
  'Gezählt wird jede Chat-Antwort, die etwas erstellt oder bearbeitet hat, Januar bis November.';

export const CHAT_TOOL_LABELS: Record<WrappedChatTool, string> = {
  sharepic: 'Sharepics',
  bild: 'KI-Bilder',
  video: 'Reels',
  dokument: 'Dokumente',
  praesentation: 'Präsentationen',
  tabelle: 'Tabellen',
  zusammenfassung: 'Zusammenfassungen',
  websuche: 'Websuche',
  parteiwissen: 'Programme und Notebooks',
  parlament: 'Parlamente',
  webseite: 'Webseiten',
  rechnen: 'Rechnen',
};

export const CHAT_TOOL_ICONS: Record<WrappedChatTool, LucideIcon> = {
  sharepic: Image,
  bild: Sparkles,
  video: Clapperboard,
  dokument: FileText,
  praesentation: Presentation,
  tabelle: Table,
  zusammenfassung: ScrollText,
  websuche: Search,
  parteiwissen: BookOpen,
  parlament: Landmark,
  webseite: Globe,
  rechnen: Calculator,
};

/** What the chat looked up on the way, as a participle phrase. */
const LOOKUP_PHRASES: Partial<Record<WrappedChatTool, string>> = {
  parteiwissen: 'in grünen Programmen und Notebooks nachgeschlagen',
  websuche: 'im Netz gesucht',
  parlament: 'in Parlamentsdokumenten nachgesehen',
  webseite: 'Webseiten gelesen',
};

const times = (count: number): string => (count === 1 ? 'einmal' : `${formatCount(count)}-mal`);

/**
 * "Dafür hat der Chat 14.800-mal in grünen Programmen und Notebooks
 * nachgeschlagen und 6.100-mal im Netz gesucht." — the two biggest lookups;
 * `null` without any.
 */
export function lookupSentence(
  tools: ReadonlyArray<{ tool: WrappedChatTool; count: number }>,
  forYou: boolean
): string | null {
  const parts = tools
    .filter((t) => LOOKUP_PHRASES[t.tool])
    .slice(0, 2)
    .map((t) => `${times(t.count)} ${LOOKUP_PHRASES[t.tool]}`);
  if (parts.length === 0) return null;
  return `Dafür hat der Chat ${forYou ? 'für dich ' : ''}${parts.join(' und ')}.`;
}

export const FORMAT_LABELS: Record<WrappedFormat, string> = {
  chat: 'Chat',
  notebook: 'Notebooks',
  search: 'Recherche',
  eigener: 'Eigener Chat',
  social: 'Social Media',
  universal: 'Universelle Texte',
  antrag: 'Anträge',
  rede: 'Reden',
  wahlprogramm: 'Wahlprogramm',
  buergeranfragen: 'Bürger*innenanfragen',
  text_improver: 'Text verbessern',
  leichte_sprache: 'Leichte Sprache',
  custom_generator: 'Eigene Grüneratoren',
  other: 'Sonstiges',
};

export const WORKS_NOTE =
  'Gezählt werden nur Inhalte, die zum Stichtag 30. November noch existierten.';

export function formatPercent(share: number): string {
  return `${Math.round(share * 100)} %`;
}

/**
 * The CO₂ as a car trip, the comparison Transparenz uses (person-kilometres,
 * `CAR_G_PER_PERSON_KM`). Without it a kilogram figure means nothing to anyone.
 */
export function carTrip(emissionsG: number, approx = false): string {
  const exact = emissionsG / CAR_G_PER_PERSON_KM;
  // An estimate gets two significant digits, not a false "1.585 km".
  const km = approx && exact >= 100 ? Number(exact.toPrecision(2)) : exact;
  return km >= 10 ? `${formatCount(Math.round(km))} km` : `${formatCount(Math.round(km * 1000))} m`;
}

/** Counted on the works slides, but not a created thing: messages and words. */
export const NOT_A_WORK = new Set(['chat_messages', 'user_messages', 'assistant_words']);

export { formatCount };

export const KIND_LABELS: Record<AdminStatsKind, string> = {
  active_users: 'Aktive Personen',
  signups: 'Neue Konten',
  mcp_connections: 'MCP-Verbindungen',
  mcp_signups: 'Neukonten über MCP',
  chats: 'Chats',
  chat_messages: 'Chat-Nachrichten',
  documents: 'Dokumente',
  designs: 'Designs',
  ai_images: 'KI-Bilder',
  notebooks: 'Notebooks',
  text_generations: 'Texte',
  reels: 'Reels',
  podcasts: 'Podcasts',
  explainables: 'Erklärseiten',
  deep_research: 'Tiefenrecherchen',
  agents: 'Agents',
  recipes: 'Rezepte',
  templates: 'Vorlagen',
  projects: 'Projekte',
  project_posts: 'Projekt-Beiträge',
};

export const USER_WORK_LABELS: Record<keyof UserWorksDto, string> = {
  chats: 'Chats',
  user_messages: 'Nachrichten von dir',
  assistant_words: 'Wörter vom Grünerator',
  documents: 'Dokumente',
  designs: 'Designs',
  ai_images: 'KI-Bilder',
  subtitled_videos: 'Untertitelte Videos',
  deep_research: 'Tiefenrecherchen',
};

const COUNTABLE = /^(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d+))?(\s.*)?$/;

/**
 * The number at the start of a formatted figure, for counting it up:
 * "1.284.000" → 1284000, "1.240 kWh" → 1240 + " kWh", "2,5 kg" → 2.5 with one
 * decimal. Anything else ("Chat", "14. September") is shown as it is.
 */
export function parseCountable(
  value: string
): { to: number; decimals: number; suffix: string } | null {
  const match = COUNTABLE.exec(value);
  if (!match) return null;
  const [, whole, fraction = '', suffix = ''] = match;
  return {
    to: Number(`${whole.replaceAll('.', '')}.${fraction || '0'}`),
    decimals: fraction.length,
    suffix,
  };
}

/** Whole days from `from` to `to` (exclusive), both ISO dates. */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
}

const ORDINAL = ['', '', 'zweite', 'dritte', 'vierte', 'fünfte', 'sechste', 'siebte'];

/**
 * How often someone was there, as a rhythm: "Das ist etwa jeder dritte Tag."
 * Silent below once a week, where a rhythm says nothing.
 */
export function dayRhythm(activeDays: number, windowDays: number): string | null {
  if (activeDays <= 0 || windowDays <= 0) return null;
  const every = Math.round(windowDays / activeDays);
  if (every <= 1) return 'Das ist fast jeder Tag.';
  const ordinal = ORDINAL[every];
  return ordinal ? `Das ist etwa jeder ${ordinal} Tag.` : null;
}

/** Publications per day or week across a window: "Im Schnitt 9 pro Woche." */
export function publishingPace(count: number, windowDays: number): string | null {
  if (count <= 0 || windowDays <= 0) return null;
  const perDay = count / windowDays;
  if (perDay > 1) return 'Im Schnitt mehr als eine am Tag.';
  const perWeek = Math.round(perDay * 7);
  if (perWeek >= 2) return `Im Schnitt ${perWeek} pro Woche.`;
  return perWeek === 1 ? 'Im Schnitt eine pro Woche.' : null;
}
