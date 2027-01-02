/**
 * Die Prüfungen der Hinweise: aus den Eingaben des Laufs werden Funde mit einem
 * Faktenblatt. Rein: kein I/O, keine Uhr. Was ein Hinweis nennen darf, steht in
 * `facts`; nur daran prüft der Code später den Text des Modells.
 *
 * Titel, Namen und Auszüge sind fremder Text und werden hier nur in eine Zeile
 * gebracht, nicht entschärft: das tun Prompt und Nachricht.
 */
import { createHash } from 'node:crypto';

import { SCHEDULE_POLL_COPY, friendHintKindSchema } from '@gruenerator/contracts';

import { berlinClock, daysBetween, shiftDay } from '../../briefing/time.js';
import { pollPath } from '../../schedulePolls/pollService.js';

import { oneLine } from './composeBriefing.js';
import { cardKey } from './tasks.js';

import type { MyOpenCard } from '../../boards/myOpenCards.js';
import type { CardHistory, TimedEvent } from './types.js';
import type { SchedulePollListItem, FriendHintKind } from '@gruenerator/contracts';

export interface Find {
  kind: FriendHintKind;
  /** `<kind>:<Fingerabdruck>`, der Schlüssel im Ledger `friend_hints`. */
  key: string;
  /** Worauf er sich bezieht (`YYYY-MM-DD`); null = ohne Datum. */
  day: string | null;
  facts: Array<{ label: string; value: string }>;
  evidence: Array<{ label: string; url: string | null }>;
  /** Stichwort, was nicht gelesen wurde. */
  notRead: string | null;
}

export interface Mention {
  notificationId: string;
  author: string;
  project: string;
  createdDay: string;
  excerpt: string | null;
  url: string;
}

export interface DealtHints {
  /** Schlüssel → Tag, an dem der Fund zuletzt dran war. */
  byKey: ReadonlyMap<string, string>;
  lastCardHintDay: string | null;
}

export const MAX_FINDS = 3;

const MIN_OVERLAP_MS = 15 * 60_000;
/** Was länger dauert, ist ein Rahmen (Klausurtag, Schicht), keine Verabredung. */
const MAX_APPOINTMENT_MS = 8 * 3_600_000;
const CARD_OVERDUE_DAYS = 14;
/** So oft stand die Karte schon im Briefing: das nächste Mal wäre das zehnte. */
const CARD_SHOWN = 9;
const CARD_AGAIN_DAYS = 30;
const CARD_HINT_GAP_DAYS = 7;
const POLL_FIRST_DAY_AHEAD = 3;

const findKey = (kind: FriendHintKind, ...parts: string[]): string =>
  `${kind}:${createHash('sha256').update(JSON.stringify(parts)).digest('hex').slice(0, 16)}`;

const shortDay = (day: string): string => `${day.slice(8, 10)}.${day.slice(5, 7)}.`;

/** „heute“, „morgen“ oder „14.01.“. */
function dayWord(day: string, today: string): string {
  if (day === today) return 'heute';
  return day === shiftDay(today, 1) ? 'morgen' : shortDay(day);
}

const titleKey = (title: string): string => title.trim().toLowerCase();
const clockOf = (iso: string): string => berlinClock(new Date(iso));
const duration = (e: TimedEvent): number => Date.parse(e.end) - Date.parse(e.start);

/** Nur ein gelesenes Ende steht im Text. */
const spanOf = (e: TimedEvent): string =>
  e.endRead ? `${clockOf(e.start)} bis ${clockOf(e.end)}` : `ab ${clockOf(e.start)}`;

/** Woher ein Termin ohne eigene Seite kommt. */
function originOf(event: TimedEvent): string {
  const names = event.sources.map((source) => {
    if (source === 'google-calendar') return 'Google Kalender';
    if (source === 'microsoft-calendar') return 'Outlook';
    return source.startsWith('subscription:') ? 'Kalender-Abo' : null;
  });
  const known = [...new Set(names.filter((name) => name !== null))];
  return known.length > 0 ? ` (${known.join(', ')})` : '';
}

const eventEvidence = (e: TimedEvent, today: string): Find['evidence'][number] => ({
  label: `${e.title}, ${dayWord(e.day, today)} ${clockOf(e.start)}${e.path ? '' : originOf(e)}`,
  url: e.path,
});

function pairs<T>(items: readonly T[]): Array<[T, T]> {
  return items.flatMap((a, i) => items.slice(i + 1).map((b): [T, T] => [a, b]));
}

/** Je Schlüssel der erste Fund. */
const unique = (finds: readonly Find[]): Find[] =>
  finds.filter((f, i) => finds.findIndex((other) => other.key === f.key) === i);

function eventPairFind(
  kind: 'ueberschneidung' | 'zwei_zeiten',
  key: string,
  [a, b]: [TimedEvent, TimedEvent],
  today: string,
  notRead: string
): Find {
  return {
    kind,
    key,
    day: a.day,
    facts: [
      { label: 'Tag', value: dayWord(a.day, today) },
      { label: 'Erster Termin', value: a.title },
      { label: 'Zeit des ersten', value: spanOf(a) },
      { label: 'Zweiter Termin', value: b.title },
      { label: 'Zeit des zweiten', value: spanOf(b) },
    ],
    evidence: [eventEvidence(a, today), eventEvidence(b, today)],
    notRead,
  };
}

export function overlapFinds(events: readonly TimedEvent[], today: string): Find[] {
  const usable = events.filter((e) => e.endRead && duration(e) <= MAX_APPOINTMENT_MS);
  const finds = pairs(usable)
    .filter(([a, b]) => {
      const shared =
        Math.min(Date.parse(a.end), Date.parse(b.end)) -
        Math.max(Date.parse(a.start), Date.parse(b.start));
      return a.day === b.day && titleKey(a.title) !== titleKey(b.title) && shared >= MIN_OVERLAP_MS;
    })
    .map((pair) => {
      const ids = pair.map((e) => `${titleKey(e.title)}@${clockOf(e.start)}`).sort();
      return eventPairFind(
        'ueberschneidung',
        findKey('ueberschneidung', pair[0].day, ...ids),
        pair,
        today,
        'Absagen und Zusagen zu den Terminen'
      );
    });
  return unique(finds);
}

export function twoTimesFinds(events: readonly TimedEvent[], today: string): Find[] {
  const finds = pairs(events)
    .filter(
      ([a, b]) =>
        a.day === b.day &&
        titleKey(a.title) === titleKey(b.title) &&
        (a.start !== b.start || (a.endRead && b.endRead && a.end !== b.end)) &&
        !a.sources.some((source) => b.sources.includes(source))
    )
    .map((pair) =>
      eventPairFind(
        'zwei_zeiten',
        findKey('zwei_zeiten', pair[0].day, titleKey(pair[0].title), ...pair.map(spanOf).sort()),
        pair,
        today,
        'Welche der beiden Zeiten gilt'
      )
    );
  return unique(finds);
}

export function lingeringCardFind(
  cards: readonly MyOpenCard[],
  history: ReadonlyMap<string, CardHistory>,
  dealt: DealtHints,
  today: string
): Find | null {
  const within = (day: string | null | undefined, days: number) =>
    !!day && daysBetween(day, today) < days;
  if (within(dealt.lastCardHintDay, CARD_HINT_GAP_DAYS)) return null;

  const candidates = cards.flatMap((card) => {
    const past = history.get(cardKey(card));
    const shown = past?.shown ?? 0;
    const overdue = card.dueDate ? daysBetween(card.dueDate, today) : 0;
    if (overdue < CARD_OVERDUE_DAYS && shown < CARD_SHOWN) return [];
    const key = findKey('karte_liegt', card.boardId, card.cardId, card.dueDate ?? '');
    if (within(past?.lastAsked, CARD_AGAIN_DAYS) || within(dealt.byKey.get(key), CARD_AGAIN_DAYS)) {
      return [];
    }
    return [{ card, key, shown, overdue }];
  });
  const [worst] = candidates.sort(
    (a, b) => Math.max(b.overdue, 0) - Math.max(a.overdue, 0) || b.shown - a.shown
  );
  if (!worst) return null;

  const { card, key, shown, overdue } = worst;
  const title = oneLine(card.title);
  return {
    kind: 'karte_liegt',
    key,
    day: card.dueDate,
    facts: [
      { label: 'Karte', value: title },
      { label: 'Board', value: oneLine(card.boardTitle) },
      ...(card.dueDate ? [{ label: 'Frist', value: shortDay(card.dueDate) }] : []),
      ...(overdue > 0 ? [{ label: 'Überfällig', value: `seit ${overdue} Tagen` }] : []),
      ...(shown > 0 ? [{ label: 'Im Briefing gestanden', value: `${shown}-mal` }] : []),
    ],
    evidence: [
      {
        label: `${title}, Board ${oneLine(card.boardTitle)}`,
        url: `/boards/${card.boardId}?card=${encodeURIComponent(card.cardId)}`,
      },
    ],
    notRead: 'Ob schon daran gearbeitet wird',
  };
}

export function mentionFinds(mentions: readonly Mention[]): Find[] {
  return mentions.map((mention) => {
    const author = oneLine(mention.author);
    const project = oneLine(mention.project);
    return {
      kind: 'erwaehnung',
      key: findKey('erwaehnung', mention.notificationId),
      day: mention.createdDay,
      facts: [
        { label: 'Von', value: author },
        { label: 'Projekt', value: project },
        { label: 'Erwähnt am', value: shortDay(mention.createdDay) },
        ...(mention.excerpt ? [{ label: 'Auszug', value: oneLine(mention.excerpt) }] : []),
      ],
      evidence: [{ label: `Erwähnung von ${author} in ${project}`, url: mention.url }],
      notRead: mention.excerpt
        ? 'Ob schon anderswo geantwortet wurde'
        : 'Wortlaut des Beitrags und ob schon geantwortet wurde',
    };
  });
}

export function pollFinds(polls: readonly SchedulePollListItem[], today: string): Find[] {
  const tomorrow = shiftDay(today, 1);
  return polls.flatMap((poll) => {
    if (!poll.isOwner || poll.status !== 'open' || poll.chosen !== null) return [];
    const ahead = daysBetween(today, poll.firstDay);
    const closing = poll.closesOn === today || poll.closesOn === tomorrow ? poll.closesOn : null;
    const day = closing ?? (ahead >= 0 && ahead <= POLL_FIRST_DAY_AHEAD ? poll.firstDay : null);
    if (!day) return [];
    const title = oneLine(poll.title);
    return [
      {
        kind: 'umfrage' as const,
        key: findKey('umfrage', poll.id, day),
        day,
        facts: [
          { label: 'Umfrage', value: title },
          {
            label: 'Antwortfrist',
            value: poll.closesOn ? dayWord(poll.closesOn, today) : 'keine',
          },
          { label: 'Erster Vorschlag', value: dayWord(poll.firstDay, today) },
          { label: 'Antworten', value: String(poll.answerCount) },
          { label: 'Termin festgelegt', value: 'noch nicht' },
        ],
        evidence: [
          { label: `${SCHEDULE_POLL_COPY.name} ${title}`, url: pollPath(poll.shareToken) },
        ],
        notRead: 'Wer noch antworten will',
      },
    ];
  });
}

/** Verbuchtes weg, heute vor morgen vor dem Rest, höchstens `MAX_FINDS`. */
export function selectFinds(finds: readonly Find[], dealt: DealtHints, today: string): Find[] {
  const tomorrow = shiftDay(today, 1);
  const rank = (day: string | null) => (day === today ? 0 : day === tomorrow ? 1 : 2);
  const kindOrder = friendHintKindSchema.options;
  return (
    finds
      // Die Frist einer liegenden Karte prüft `lingeringCardFind` selbst.
      .filter((f) => f.kind === 'karte_liegt' || !dealt.byKey.has(f.key))
      .sort(
        (a, b) => rank(a.day) - rank(b.day) || kindOrder.indexOf(a.kind) - kindOrder.indexOf(b.kind)
      )
      .slice(0, MAX_FINDS)
  );
}
