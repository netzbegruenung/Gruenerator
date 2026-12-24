/** Was Groalas Tagesbriefing liest und was das Modell dazu schreibt. */
import { type FriendTone } from '@gruenerator/contracts';

import type { MyOpenCard } from '../../boards/myOpenCards.js';
import type { BriefingLocale, Lagebild, LvNewsItem } from '../../briefing/types.js';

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
  /** Ebene der ersten Rolle (`bund`, `land`, `kreisverband` …), oder null. */
  ebene: string | null;
  tone: FriendTone;
  memoryLines: string;
  /** null = ausgeschaltet oder nicht lesbar. */
  cards: MyOpenCard[] | null;
  events: BriefingEvent[] | null;
  /** Eingeschaltet, aber (ganz oder teilweise) gescheitert. */
  unreadable: Array<'boards' | 'kalender'>;
  projectNews: BriefingNews[];
  /** Schlüssel `<boardId>:<cardId>`. */
  cardHistory: Map<string, CardHistory>;
  /** So viele Briefings in Folge blieben ungeöffnet. */
  unopenedStreak: number;
  lagebild: Lagebild | null;
  /** Anzeigename des LV (z. B. „Bayern"), nur bei LGS-Rolle. */
  lvName: string | null;
  lvNews: LvNewsItem[];
  /** Neueste Artikel der Bundespartei (gruene.de bzw. gruene.at), für alle. */
  partyNews: LvNewsItem[];
  /** Schalter „Rückblick und Vorschläge“. */
  recapOn: boolean;
  recent: RecentWorkItem[];
}

/** Was das Modell persönlich beisteuert: nur die Sätze zwischen den Fakten. */
export interface PersonalLines {
  intro: string;
  tasksLead: string | null;
  eventsLead: string | null;
  projectLead: string | null;
  newsLead: string | null;
  /** Rückblick auf die eigene Arbeit, oder null. */
  recap: string | null;
  basedOn: string | null;
  suggestions: string[];
}
