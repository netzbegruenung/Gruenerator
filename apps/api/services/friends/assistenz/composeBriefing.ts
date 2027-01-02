/**
 * Baut aus den Eingaben die fertige Briefing-Nachricht. Rein: kein I/O, keine
 * Uhr (die Zeit kommt als Argument), damit jede Form im Test festgehalten ist.
 *
 * Im Chat steht die Kurzform: Gruß, ein Satz, höchstens vier Punkte, ein Link.
 * Die Karte auf `/friends` bekommt dieselben Fakten vollständig, samt Rückblick.
 *
 * Was deterministisch ist, bleibt es: jeder Punkt mit Titel, Name, Uhrzeit oder
 * Zahl kommt von hier. Das Modell steuert nur den einen Satz, den Rückblick und
 * die Vorschläge bei (`PersonalLines`); fehlen die, greifen feste Sätze. Titel
 * aus Karten, Terminen, Beiträgen und Dateien sind fremder Text.
 */
import { type FriendBriefing } from '@gruenerator/contracts';
import { getGreeting } from '@gruenerator/shared/utils';

import { berlinDay, berlinHour, daysBetween, weekdayOf } from '../../briefing/time.js';

import { cardKey, orderTasks } from './tasks.js';

import type { MyOpenCard } from '../../boards/myOpenCards.js';
import type { BriefingLocale } from '../../briefing/types.js';
import type { BriefingEvent, BriefingInputs, BriefingNews, PersonalLines } from './types.js';

/** Höchstens so viele Punkte im Chat, davon so viele Termine. */
export const MAX_POINTS = 4;
export const MAX_EVENT_POINTS = 2;
export const INTRO_MAX = 160;
/** Für die Karte auf `/friends`; Aufgaben stehen dort alle. */
const MAX_EVENT_LINES = 3;
const MAX_PROJECT_LINES = 3;
const MAX_SUGGESTIONS = 2;
/** Ab so vielen eigenen Chats/Dokumenten gibt es einen Rückblick. */
const MIN_RECENT_FOR_RECAP = 2;
/** Jedes so vielte ungeöffnete Briefing in Folge fragt nach. */
const ASK_LESS_OFTEN_EVERY = 5;
const TITLE_MAX = 200;

const WEEKDAY_SHORT = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
const WEEKDAY_LONG = [
  'Sonntag',
  'Montag',
  'Dienstag',
  'Mittwoch',
  'Donnerstag',
  'Freitag',
  'Samstag',
];
const MONTHS_DE = [
  'Jan.',
  'Feb.',
  'März',
  'Apr.',
  'Mai',
  'Juni',
  'Juli',
  'Aug.',
  'Sep.',
  'Okt.',
  'Nov.',
  'Dez.',
];
const MONTHS_AT = ['Jän.', ...MONTHS_DE.slice(1)];

const NUMBER_WORDS = [
  'null',
  'eine',
  'zwei',
  'drei',
  'vier',
  'fünf',
  'sechs',
  'sieben',
  'acht',
  'neun',
  'zehn',
  'elf',
  'zwölf',
];

export function countWord(n: number): string {
  return NUMBER_WORDS[n] ?? String(n);
}

/** Fremder Text in einer Zeile. */
export function oneLine(text: string): string {
  return text.replace(/\s+/g, ' ').trim().slice(0, TITLE_MAX);
}

/** Markdown-Steuerzeichen in fremdem Text entschärfen (Titel, Quellen). */
export function escapeMarkdown(text: string): string {
  return text.replace(/([\\`*_[\]<>#])/g, '\\$1');
}

export function safeUrl(url: string): string {
  return url.replace(/\(/g, '%28').replace(/\)/g, '%29').replace(/\s/g, '%20');
}

function formatDayMonth(day: string, locale: BriefingLocale): string {
  const [, month, date] = day.split('-').map(Number);
  const months = locale === 'de-AT' ? MONTHS_AT : MONTHS_DE;
  return `${date}. ${months[month - 1]}`;
}

export function briefingTitle(day: string, locale: BriefingLocale): string {
  return `Dein Tag · ${formatDayMonth(day, locale)}`;
}

/** „überfällig seit Mo", „heute fällig", „morgen fällig", „bis Freitag", „bis 20. Nov." */
export function dueLabel(due: string | null, today: string, locale: BriefingLocale): string | null {
  if (!due) return null;
  const delta = daysBetween(today, due);
  if (delta < 0) {
    return -delta <= 6
      ? `überfällig seit ${WEEKDAY_SHORT[weekdayOf(due)]}`
      : `überfällig seit ${formatDayMonth(due, locale)}`;
  }
  if (delta === 0) return 'heute fällig';
  if (delta === 1) return 'morgen fällig';
  if (delta <= 6) return `bis ${WEEKDAY_LONG[weekdayOf(due)]}`;
  return `bis ${formatDayMonth(due, locale)}`;
}

const safeText = (text: string) => escapeMarkdown(oneLine(text));

const cardUrl = (card: MyOpenCard) =>
  `/boards/${card.boardId}?card=${encodeURIComponent(card.cardId)}`;

function taskLine(card: MyOpenCard, today: string, locale: BriefingLocale): string {
  const label = dueLabel(card.dueDate, today, locale);
  const link = `[${safeText(card.boardTitle)}](${cardUrl(card)})`;
  return `- **${safeText(card.title)}**${label ? `: ${label}` : ''} · ${link}`;
}

function eventLine(event: BriefingEvent, today: string): string {
  if (event.running) return `- läuft noch: ${safeText(event.title)}`;
  const prefix = event.day === today ? '' : 'morgen ';
  return event.clock
    ? `- ${prefix}${event.clock} ${safeText(event.title)}`
    : `- ${prefix}ganztägig: ${safeText(event.title)}`;
}

/** „heute, 18:00 Uhr“, „morgen, ganztägig“ oder „läuft noch“. */
function eventDetail(event: BriefingEvent, today: string): string {
  if (event.running) return 'läuft noch';
  return `${event.day === today ? 'heute' : 'morgen'}, ${event.clock ? `${event.clock} Uhr` : 'ganztägig'}`;
}

function projectLine(item: BriefingNews): string {
  const text = safeText(item.text);
  return item.url ? `- [${text}](${safeUrl(item.url)})` : `- ${text}`;
}

function projectHeading(shown: readonly BriefingNews[]): string {
  const files = shown.filter((n) => n.key.startsWith('file:')).length;
  if (files === 0) return 'Neu in deinen Projekten';
  return files === shown.length ? 'Neu in deinen Ordnern' : 'Neu in deinen Projekten und Ordnern';
}

/** Der Gruß mit Namen, mit Satzzeichen am Ende. Vor 6 Uhr grüßt das Briefing wie am Morgen. */
export function greetingLine(
  firstName: string | null,
  locale: BriefingLocale,
  hour: number
): string {
  const greeting = getGreeting(locale, firstName, { short: true, hour: Math.max(hour, 6) });
  return /[.!?]$/.test(greeting) ? greeting : `${greeting}.`;
}

export const recapAllowed = (inputs: BriefingInputs): boolean =>
  inputs.recapOn && inputs.recent.length >= MIN_RECENT_FOR_RECAP;

/** Die feste Einleitung. Sie nennt nur, was gelesen wurde. */
export function fallbackIntro(inputs: BriefingInputs, today: string): string {
  const open = inputs.cards?.length ?? 0;
  const due = inputs.cards?.filter((c) => c.dueDate === today).length ?? 0;
  const events = inputs.events?.filter((e) => e.day === today).length ?? 0;
  const appointments = events === 1 ? 'ein Termin' : `${countWord(events)} Termine`;
  if (due > 0) {
    const tasks = due === 1 ? 'ist eine Aufgabe fällig' : `sind ${countWord(due)} Aufgaben fällig`;
    const also =
      events > 0 ? `, außerdem ${events === 1 ? 'steht' : 'stehen'} ${appointments} an` : '';
    return `Heute ${tasks}${also}.`;
  }
  if (open > 0) {
    return open === 1
      ? 'Auf deinen Boards ist eine Aufgabe offen.'
      : `Auf deinen Boards sind ${countWord(open)} Aufgaben offen.`;
  }
  if (events > 0) return `Heute ${events === 1 ? 'steht' : 'stehen'} ${appointments} an.`;
  return 'Schön, dass du da bist.';
}

export interface ComposedBriefing {
  title: string;
  markdown: string;
  /** Dieselben Fakten in Teilen, für die Karte auf `/friends`. */
  card: FriendBriefing;
  /** Nur Anzahlen, für Push, Mail und Ledger. */
  counts: string;
  followUpSuggestions: string[];
  seen: string[];
}

type Section = FriendBriefing['sections'][number];

/** Die Abschnitte der Karte; einer ohne Einträge steht nur da, wenn er etwas zu sagen hat. */
function cardSections(parts: Partial<Section>[]): Section[] {
  return parts
    .map((part) => ({ title: '', items: [], note: null, ...part }))
    .filter((section) => section.items.length > 0 || section.note);
}

const counted = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Was im Chat als Punkt steht: Termine von heute, dann Aufgaben, Neues nur mit Platz. */
export function briefingPoints(inputs: BriefingInputs, today: string) {
  const events = (inputs.events ?? []).filter((e) => e.day === today).slice(0, MAX_EVENT_POINTS);
  const tasks = orderTasks(inputs.cards ?? [], today).slice(0, MAX_POINTS - events.length);
  const news = events.length + tasks.length < MAX_POINTS ? inputs.projectNews.slice(0, 1) : [];
  return { events, tasks, news };
}

export function composeBriefing(
  inputs: BriefingInputs,
  personal: PersonalLines | null,
  now: Date
): ComposedBriefing | null {
  const today = berlinDay(now);
  const { locale, unreadable } = inputs;
  const tasks = orderTasks(inputs.cards ?? [], today);
  const events = inputs.events ?? [];
  const project = inputs.projectNews.slice(0, MAX_PROJECT_LINES);
  const points = briefingPoints(inputs, today);
  const recap = personal?.recap ?? null;

  const lines = [
    ...points.events.map((e) => eventLine(e, today)),
    ...points.tasks.map((c) => taskLine(c, today, locale)),
    ...points.news.map(projectLine),
  ];
  // Rückblick allein ist keine Nachricht.
  if (lines.length === 0 && unreadable.length === 0) return null;

  // Wie in einer Mail: der Gruß steht für sich, dann ein Absatz Abstand.
  const blocks: string[] = [greetingLine(inputs.firstName, locale, berlinHour(now))];
  const streak = inputs.unopenedStreak;
  if (streak > 0 && streak % ASK_LESS_OFTEN_EVERY === 0) {
    blocks.push(
      `Die letzten ${countWord(streak)} Briefings hast du nicht geöffnet. Soll ich seltener schreiben?`
    );
  }
  const intro = personal?.intro || fallbackIntro(inputs, today);
  // Der Satz des Modells ist Prosa, kein Markdown.
  blocks.push(escapeMarkdown(intro));
  if (lines.length > 0) blocks.push(lines.join('\n'));

  const tasksNote = !unreadable.includes('boards')
    ? null
    : tasks.length > 0
      ? 'Nicht alle deine Boards konnte ich heute lesen.'
      : 'Deine Boards konnte ich heute nicht lesen.';
  const eventsNote = !unreadable.includes('kalender')
    ? null
    : // `events !== null`: etwas war lesbar, auch wenn darin nichts ansteht.
      inputs.events !== null
      ? 'Nicht alle deine Kalender konnte ich heute lesen.'
      : 'Deinen Kalender konnte ich heute nicht lesen.';
  blocks.push(...[tasksNote, eventsNote].filter((note) => note !== null));
  blocks.push('[Alles für heute](/friends)');

  let suggestions: string[] = [];
  if (inputs.recapOn) {
    suggestions = personal?.suggestions.slice(0, MAX_SUGGESTIONS) ?? [];
    if (suggestions.length === 0 && points.tasks[0]) {
      suggestions = [`Hilf mir mit „${oneLine(points.tasks[0].title)}“`];
    }
  }

  const counts = [
    ...(tasks.length > 0 ? [counted(tasks.length, 'Aufgabe', 'Aufgaben')] : []),
    ...(events.length > 0 ? [counted(events.length, 'Termin', 'Termine')] : []),
    ...(project.length > 0 ? [counted(project.length, 'Neuigkeit', 'Neuigkeiten')] : []),
  ];

  return {
    title: briefingTitle(today, locale),
    markdown: blocks.join('\n\n'),
    card: {
      intro,
      sections: cardSections([
        {
          title: 'Auf deinen Boards',
          // Alle: Die Karte kürzt selbst und klappt auf.
          items: tasks.map((c) => ({
            title: oneLine(c.title),
            detail: [dueLabel(c.dueDate, today, locale), oneLine(c.boardTitle)]
              .filter(Boolean)
              .join(' · '),
            url: cardUrl(c),
          })),
          note: tasksNote,
        },
        {
          title: 'Termine',
          items: events.slice(0, MAX_EVENT_LINES).map((e) => ({
            title: oneLine(e.title),
            detail: eventDetail(e, today),
            url: null,
          })),
          note: eventsNote,
        },
        {
          title: projectHeading(project),
          items: project.map((n) => ({ title: oneLine(n.text), detail: null, url: n.url })),
        },
      ]),
      recap,
    },
    counts: counts.join(' · ') || 'Nicht alles war lesbar',
    followUpSuggestions: suggestions,
    seen: [
      ...points.tasks.map((c) => `stand:karte:${cardKey(c)}`),
      // Alles, was die Karte auf `/friends` zeigt, nicht nur der eine Punkt im Chat.
      ...project.map((n) => n.key),
    ],
  };
}
