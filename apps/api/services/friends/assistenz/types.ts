/** Was Groalas Tagesbriefing liest und was das Modell dazu schreibt. */
import { type FriendTone } from '@gruenerator/contracts';

import type { MyOpenCard } from '../../boards/myOpenCards.js';
import type { BriefingLocale } from '../../briefing/types.js';

/** Eigene Arbeit der letzten Tage — Grundlage für den Rückblick. */
export interface RecentWorkItem {
  /** Stabile Kurz-Id für `basedOn` (`c1`, `d1` …). */
  ref: string;
  kind: 'chat' | 'document';
  title: string;
  /** Tags eines Chats bzw. Untertyp eines Dokuments. */
  detail: string | null;
  /** `YYYY-MM-DD` (Berlin) */
  day: string;
}

export interface BriefingEvent {
  title: string;
  /** `YYYY-MM-DD` (Berlin), heute oder morgen. */
  day: string;
  /** „18:00“; null = ganztägig oder `running`. */
  clock: string | null;
  /** Ein Termin mit Uhrzeit, der vor heute begann und noch läuft. */
  running?: true;
}

/** Ein Termin mit Uhrzeit, mit Ende und Herkunft: Grundlage der Kalender-Prüfungen. */
export interface TimedEvent {
  title: string;
  /** `YYYY-MM-DD` (Berlin), heute oder morgen. */
  day: string;
  /** ISO-Zeitpunkt */
  start: string;
  /** ISO-Zeitpunkt */
  end: string;
  /** false: das Ende ist angenommen, nicht gelesen. */
  endRead: boolean;
  /** `google-calendar`, `microsoft-calendar`, `event`, `poll` oder `subscription:<calendarId>`. */
  sources: string[];
  /** App-Pfad, null bei fremden Kalendern. */
  path: string | null;
}

/** Ein neuer Beitrag oder eine neue Datei; `key` ist der Fingerabdruck in `seen`. */
export interface BriefingNews {
  key: string;
  text: string;
  url: string | null;
}

/** Wie oft eine Karte in früheren Briefings stand und wann zuletzt nach ihr gefragt wurde. */
export interface CardHistory {
  shown: number;
  lastAsked: string | null;
}

export interface BriefingInputs {
  userId: string;
  firstName: string | null;
  locale: BriefingLocale;
  /** „Dein Kontext"-Zeile aus der ersten Rolle, oder null. */
  roleLine: string | null;
  tone: FriendTone;
  memoryLines: string;
  /** null = ausgeschaltet oder nicht lesbar. */
  cards: MyOpenCard[] | null;
  events: BriefingEvent[] | null;
  /** Wie `events`, null unter denselben Bedingungen. */
  timedEvents: TimedEvent[] | null;
  /** Eingeschaltet, aber (ganz oder teilweise) gescheitert. */
  unreadable: Array<'boards' | 'kalender'>;
  projectNews: BriefingNews[];
  /** Schlüssel `<boardId>:<cardId>`. */
  cardHistory: Map<string, CardHistory>;
  /** So viele Briefings in Folge blieben ungeöffnet. */
  unopenedStreak: number;
  /** Schalter „Rückblick und Vorschläge“. */
  recapOn: boolean;
  recent: RecentWorkItem[];
}

/** Was das Modell persönlich beisteuert: nur die Sätze um die Fakten. */
export interface PersonalLines {
  intro: string;
  /** Rückblick auf die eigene Arbeit, oder null. */
  recap: string | null;
  basedOn: string | null;
  suggestions: string[];
}
