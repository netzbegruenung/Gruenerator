/**
 * Baut aus den Eingaben die fertige Briefing-Nachricht. Rein: kein I/O, keine
 * Uhr (die Zeit kommt als Argument), damit jede Form im Test festgehalten ist.
 *
 * Was deterministisch ist, bleibt es: jeder Satz mit Titel, Name, Uhrzeit oder
 * Zahl kommt von hier. Das Modell steuert nur Einleitung, Überleitungen,
 * Rückblick und Vorschläge bei (`PersonalLines`); fehlen die, greifen feste
 * Sätze. Titel aus Karten, Terminen, Beiträgen und Dateien sind fremder Text.
 */
import { type FriendBriefing } from '@gruenerator/contracts';
import { getGreeting } from '@gruenerator/shared/utils';

import { berlinDay, berlinHour, daysBetween, weekdayOf } from '../../briefing/time.js';
import { TOPIC_NAMES } from '../../monitor/types.js';

import { cardKey, cardToAskAbout, orderTasks } from './tasks.js';

import type { MyOpenCard } from '../../boards/myOpenCards.js';
import type { BriefingLocale, LagebildItem } from '../../briefing/types.js';
import type { BriefingEvent, BriefingInputs, BriefingNews, PersonalLines } from './types.js';

export const MAX_TASK_LINES = 3;
/** Auf der Karte von `/friends`, wenn die Aufgaben dort allein stehen. */
const MAX_TASKS_ALONE = 6;
export const MAX_EVENT_LINES = 3;
export const MAX_PROJECT_LINES = 3;
const MAX_NEWS_LINES = 4;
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

/** Kommunale Ebenen lesen Alltagsthemen zuerst, Europa liest Europa zuerst. */
const PREFERRED_TOPICS_BY_EBENE: Record<string, readonly string[]> = {
  europa: ['europa'],
  kreisverband: ['mobilitaet', 'soziales', 'bildung', 'klima'],
  ortsverband: ['mobilitaet', 'soziales', 'bildung', 'klima'],
  bezirk: ['mobilitaet', 'soziales', 'bildung', 'klima'],
  gemeinde: ['mobilitaet', 'soziales', 'bildung', 'klima'],
};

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

function safeUrl(url: string): string {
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

function orderLagebild(items: readonly LagebildItem[], ebene: string | null): LagebildItem[] {
  const preferred = (ebene && PREFERRED_TOPICS_BY_EBENE[ebene]) || [];
  const rank = (item: LagebildItem) => {
    if (item.kind === 'partei') return -1;
    const i = item.topic ? preferred.indexOf(item.topic) : -1;
    return i === -1 ? preferred.length : i;
  };
  return [...items].sort((a, b) => rank(a) - rank(b));
}

function lagebildLine(item: LagebildItem): string {
  const label =
    item.kind === 'partei'
      ? 'Grüne in den Medien'
      : (item.topic && TOPIC_NAMES[item.topic]) || 'Welt';
  return `- **${label}:** ${escapeMarkdown(item.text)} ([${escapeMarkdown(item.source)}](${safeUrl(item.url)}))`;
}

function lvDayLabel(day: string, today: string, locale: BriefingLocale): string {
  const delta = daysBetween(day, today);
  if (delta <= 0) return 'heute';
  if (delta === 1) return 'gestern';
  return formatDayMonth(day, locale);
}

/** Die Lage-Zeilen: LV, Partei, dann das Lagebild — je Quelle einmal. */
function newsLines(inputs: BriefingInputs, today: string): Array<{ url: string; line: string }> {
  const lines: Array<{ url: string; line: string }> = [];
  const lvLabel = inputs.locale === 'de-AT' ? 'Neu in der Landesorganisation' : 'Neu im LV';
  const lv = inputs.lvName ? inputs.lvNews[0] : undefined;
  if (lv && inputs.lvName) {
    lines.push({
      url: lv.url,
      line: `- **${lvLabel} ${safeText(inputs.lvName)}:** „${safeText(lv.title)}“ (${lvDayLabel(lv.day, today, inputs.locale)}) ([${safeText(lv.sourceName)}](${safeUrl(lv.url)}))`,
    });
  }
  const party = inputs.partyNews[0];
  if (party) {
    lines.push({
      url: party.url,
      line: `- **Neu bei den Grünen:** „${safeText(party.title)}“ (${lvDayLabel(party.day, today, inputs.locale)}, [${safeText(party.sourceName)}](${safeUrl(party.url)}))`,
    });
  }
  for (const item of orderLagebild(inputs.lagebild?.items ?? [], inputs.ebene)) {
    lines.push({ url: item.url, line: lagebildLine(item) });
  }
  return lines
    .filter((entry, i) => lines.findIndex((other) => other.url === entry.url) === i)
    .slice(0, MAX_NEWS_LINES);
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

/** Die festen Überleitungen, wenn das Modell keine geliefert hat. */
const FALLBACK_TASKS_LEAD = 'Auf deinen Boards:';
const FALLBACK_EVENTS_LEAD = 'Termine:';
const FALLBACK_NEWS_LEAD = 'Und das ist gerade los:';

/** Die feste Einleitung. Sie nennt nur, was gelesen wurde. */
export function fallbackIntro(inputs: BriefingInputs, today: string): string {
  const open = inputs.cards?.length ?? 0;
  const due = inputs.cards?.filter((c) => c.dueDate === today).length ?? 0;
  const events = inputs.events?.filter((e) => e.day === today).length ?? 0;
  const appointments = events === 1 ? 'ein Termin' : `${countWord(events)} Termine`;
  if (due > 0) {
    const tasks = due === 1 ? 'ist eine Aufgabe fällig' : `sind ${countWord(due)} Aufgaben fällig`;
    const also =
      events > 0 ? ` Außerdem ${events === 1 ? 'steht' : 'stehen'} ${appointments} an.` : '';
    return `Heute ${tasks}.${also}`;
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
  refs: string[];
}

type Section = FriendBriefing['sections'][number];

/** Die Abschnitte der Karte; einer ohne Einträge steht nur da, wenn er etwas zu sagen hat. */
function cardSections(parts: Partial<Section>[]): Section[] {
  return parts
    .map((part) => ({ title: '', items: [], more: null, note: null, ...part }))
    .filter((section) => section.items.length > 0 || section.note);
}

const counted = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function composeBriefing(
  inputs: BriefingInputs,
  personal: PersonalLines | null,
  now: Date
): ComposedBriefing | null {
  const today = berlinDay(now);
  const { locale, unreadable } = inputs;
  const tasks = orderTasks(inputs.cards ?? [], today);
  const shownTasks = tasks.slice(0, MAX_TASK_LINES);
  const events = inputs.events ?? [];
  const project = inputs.projectNews.slice(0, MAX_PROJECT_LINES);
  const news = newsLines(inputs, today);
  const recap = personal?.recap ?? null;

  if (
    tasks.length === 0 &&
    events.length === 0 &&
    project.length === 0 &&
    news.length === 0 &&
    unreadable.length === 0 &&
    !recap
  ) {
    return null;
  }

  // Die Sätze des Modells sind Prosa, kein Markdown.
  const prose = (text: string | null | undefined) => (text ? escapeMarkdown(text) : null);

  // Wie in einer Mail: der Gruß steht für sich, dann ein Absatz Abstand.
  const blocks: string[] = [greetingLine(inputs.firstName, locale, berlinHour(now))];
  const streak = inputs.unopenedStreak;
  if (streak > 0 && streak % ASK_LESS_OFTEN_EVERY === 0) {
    blocks.push(
      `Die letzten ${countWord(streak)} Briefings hast du nicht geöffnet. Soll ich seltener schreiben?`
    );
  }
  const intro = personal?.intro || fallbackIntro(inputs, today);
  blocks.push(escapeMarkdown(intro));

  const ask = cardToAskAbout(shownTasks, inputs.cardHistory, today);
  const rest = tasks.length - shownTasks.length;
  const tasksNote = !unreadable.includes('boards')
    ? null
    : tasks.length > 0
      ? 'Nicht alle deine Boards konnte ich heute lesen.'
      : 'Deine Boards konnte ich heute nicht lesen.';
  const taskBlock: string[] = [];
  if (shownTasks.length > 0) {
    taskBlock.push(prose(personal?.tasksLead) ?? FALLBACK_TASKS_LEAD);
    for (const card of shownTasks) {
      taskBlock.push(taskLine(card, today, locale));
      if (card === ask) {
        taskBlock.push('  Die Karte liegt schon länger. Verschieben, abgeben oder streichen?');
      }
    }
    // Leerzeile davor, sonst gehört die Zeile zum letzten Listenpunkt.
    if (rest > 0) taskBlock.push('', `[und ${rest} weitere](/boards)`);
  }
  if (tasksNote) taskBlock.push(...(tasks.length > 0 ? [''] : []), tasksNote);
  if (taskBlock.length > 0) blocks.push(taskBlock.join('\n'));

  const shownEvents = events.slice(0, MAX_EVENT_LINES);
  const eventsNote = !unreadable.includes('kalender')
    ? null
    : // `events !== null`: etwas war lesbar, auch wenn darin nichts ansteht.
      inputs.events !== null
      ? 'Nicht alle deine Kalender konnte ich heute lesen.'
      : 'Deinen Kalender konnte ich heute nicht lesen.';
  const eventBlock: string[] = [];
  if (events.length > 0) {
    eventBlock.push(
      prose(personal?.eventsLead) ?? FALLBACK_EVENTS_LEAD,
      ...shownEvents.map((e) => eventLine(e, today))
    );
  }
  if (eventsNote) eventBlock.push(...(events.length > 0 ? [''] : []), eventsNote);
  if (eventBlock.length > 0) blocks.push(eventBlock.join('\n'));

  if (project.length > 0) {
    blocks.push(
      [
        prose(personal?.projectLead) ?? `${projectHeading(project)}:`,
        ...project.map(projectLine),
      ].join('\n')
    );
  }
  if (news.length > 0) {
    blocks.push(
      [prose(personal?.newsLead) ?? FALLBACK_NEWS_LEAD, ...news.map((n) => n.line)].join('\n')
    );
  }
  if (recap) blocks.push(escapeMarkdown(recap));

  let suggestions: string[] = [];
  if (inputs.recapOn) {
    suggestions = personal?.suggestions.slice(0, MAX_SUGGESTIONS) ?? [];
    if (suggestions.length === 0 && shownTasks[0]) {
      suggestions = [`Hilf mir mit „${oneLine(shownTasks[0].title)}“`];
    }
  }

  const counts = [
    ...(tasks.length > 0 ? [counted(tasks.length, 'Aufgabe', 'Aufgaben')] : []),
    ...(events.length > 0 ? [counted(events.length, 'Termin', 'Termine')] : []),
    ...(project.length > 0 ? [counted(project.length, 'Neuigkeit', 'Neuigkeiten')] : []),
    ...(news.length > 0 ? ['Lagebild'] : []),
  ];

  const otherSections = cardSections([
    {
      title: 'Termine',
      items: shownEvents.map((e) => ({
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
  ]);
  const cardTasks = tasks.slice(0, otherSections.length > 0 ? MAX_TASK_LINES : MAX_TASKS_ALONE);
  const cardRest = tasks.length - cardTasks.length;
  const taskSection = cardSections([
    {
      title: 'Auf deinen Boards',
      items: cardTasks.map((c) => ({
        title: oneLine(c.title),
        detail: [dueLabel(c.dueDate, today, locale), oneLine(c.boardTitle)]
          .filter(Boolean)
          .join(' · '),
        url: cardUrl(c),
      })),
      more: cardRest > 0 ? { label: `und ${cardRest} weitere`, url: '/boards' } : null,
      note: tasksNote,
    },
  ]);

  return {
    title: briefingTitle(today, locale),
    markdown: blocks.join('\n\n'),
    card: {
      intro,
      sections: [...taskSection, ...otherSections],
      recap,
      suggestion: suggestions[0] ?? null,
    },
    counts: counts.join(' · ') || (recap ? 'Dein Rückblick' : 'Nicht alles war lesbar'),
    followUpSuggestions: suggestions,
    seen: [
      ...shownTasks.map((c) => `stand:karte:${cardKey(c)}`),
      ...(ask ? [`frage:karte:${cardKey(ask)}`] : []),
      ...project.map((n) => n.key),
      ...news.map((n) => `news:${n.url}`),
    ],
    refs: news.map((n) => n.url),
  };
}
