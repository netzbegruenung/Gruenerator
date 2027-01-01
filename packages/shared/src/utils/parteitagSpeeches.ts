/**
 * Anzeige-Logik der Parteitags-Reden, geteilt von Web und App.
 *
 * Die Seite zeigt jede Person auf dem Platz, auf den sie gewählt wurde — nie
 * Wahlgänge, Gegenkandidaturen oder Prozente. Wer einen Wahlgang verlor und
 * später gewählt wurde, trägt `electedPlace`; wer gar nicht auf der Liste
 * steht, bekommt keinen Platz.
 */
import {
  type ConventionSpeechPublic,
  type SeatType,
  type SubtitleWord,
} from '@gruenerator/contracts';

type PlacedSpeech = Pick<ConventionSpeechPublic, 'listPlace' | 'elected' | 'electedPlace'>;

/** Platz auf der beschlossenen Liste, oder `null` für eine Rede ohne Listenplatz. */
export function speechDisplayPlace(speech: PlacedSpeech): number | null {
  // `??` statt `!== null`: Antworten älterer Server tragen das Feld gar nicht.
  return speech.electedPlace ?? (speech.elected === false ? null : speech.listPlace);
}

/** Platzart folgt dem Platz: ungerade Plätze sind Frauenplätze. */
export function seatTypeOfPlace(place: number): SeatType {
  return place % 2 === 1 ? 'frauenplatz' : 'offen';
}

export const SEAT_TYPE_LABEL: Record<SeatType, string> = {
  frauenplatz: 'Frauenplatz',
  offen: 'offener Platz',
};

export function speechPersonName(speech: Pick<ConventionSpeechPublic, 'firstName' | 'lastName'>) {
  return `${speech.firstName} ${speech.lastName}`.trim();
}

/** Suche über Name und Kreisverband, ohne Groß- und Kleinschreibung. */
export function speechMatchesSearch(
  speech: Pick<ConventionSpeechPublic, 'firstName' | 'lastName' | 'kv'>,
  search: string
): boolean {
  const q = search.trim().toLowerCase();
  return !q || `${speechPersonName(speech)} ${speech.kv}`.toLowerCase().includes(q);
}

export function formatSpeechDuration(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

/** Nach Platz sortiert, Reden ohne Platz ans Ende, bei Gleichstand nach Nachname. */
export function compareSpeechesByPlace(
  a: PlacedSpeech & Pick<ConventionSpeechPublic, 'lastName'>,
  b: PlacedSpeech & Pick<ConventionSpeechPublic, 'lastName'>
): number {
  const pa = speechDisplayPlace(a) ?? Number.POSITIVE_INFINITY;
  const pb = speechDisplayPlace(b) ?? Number.POSITIVE_INFINITY;
  return pa - pb || a.lastName.localeCompare(b.lastName, 'de');
}

export interface SpeechDayGroup<T> {
  /** ISO-Tag. */
  day: string;
  dayLabel: string;
  speeches: T[];
  /** Kleinster und größter Listenplatz des Tages, `null` ohne Platz. */
  firstPlace: number | null;
  lastPlace: number | null;
}

/** Reden je Tag (chronologisch), innerhalb des Tages nach Platz. */
export function groupSpeechesByDay<
  T extends PlacedSpeech & Pick<ConventionSpeechPublic, 'day' | 'dayLabel' | 'lastName'>,
>(speeches: readonly T[]): SpeechDayGroup<T>[] {
  const byDay = new Map<string, T[]>();
  for (const s of speeches) {
    const list = byDay.get(s.day);
    if (list) list.push(s);
    else byDay.set(s.day, [s]);
  }
  return [...byDay.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([day, list]) => {
      const sorted = [...list].sort(compareSpeechesByPlace);
      const places = sorted.map(speechDisplayPlace).filter((p): p is number => p !== null);
      return {
        day,
        dayLabel: sorted[0]!.dayLabel,
        speeches: sorted,
        firstPlace: places.length > 0 ? Math.min(...places) : null,
        lastPlace: places.length > 0 ? Math.max(...places) : null,
      };
    });
}

export interface TranscriptSentence {
  /** Fortlaufende Nummer über die ganze Rede. */
  index: number;
  /** Sekunden ab Beginn des Reels. */
  start: number;
  end: number;
  text: string;
}

/** Pause, ab der ein neuer Absatz beginnt. */
const PARAGRAPH_PAUSE_S = 1.2;
/** Spätestens nach so vielen Sätzen beginnt ein neuer Absatz. */
const MAX_SENTENCES_PER_PARAGRAPH = 4;
const SENTENCE_END = /[.?!…]["“”«»]?$/;

/**
 * Zerlegt die Wort-Zeitstempel einer Rede in Sätze und Absätze. Absätze
 * entstehen an Sprechpausen, spätestens nach vier Sätzen. Ein einzelnes Wort
 * vor dem ersten Satz (Rest der Moderation, z. B. „Wort.“) fällt weg.
 */
export function transcriptParagraphs(words: readonly SubtitleWord[]): TranscriptSentence[][] {
  const sentences: { start: number; end: number; text: string; pauseBefore: number }[] = [];
  let current: SubtitleWord[] = [];
  let prevEnd = 0;
  let pauseBefore = 0;
  const flush = () => {
    if (current.length === 0) return;
    sentences.push({
      start: current[0]!.start,
      end: current[current.length - 1]!.end,
      text: current.map((w) => w.word.trim()).join(' '),
      pauseBefore,
    });
    current = [];
  };
  for (const w of words) {
    if (w.word.trim() === '') continue;
    if (current.length === 0) pauseBefore = w.start - prevEnd;
    current.push(w);
    prevEnd = w.end;
    if (SENTENCE_END.test(w.word.trim())) flush();
  }
  flush();
  while (sentences.length > 1 && sentences[0]!.text.split(' ').length < 2) sentences.shift();

  const paragraphs: TranscriptSentence[][] = [];
  sentences.forEach((s, index) => {
    const last = paragraphs[paragraphs.length - 1];
    const sentence = { index, start: s.start, end: s.end, text: s.text };
    if (!last || s.pauseBefore > PARAGRAPH_PAUSE_S || last.length >= MAX_SENTENCES_PER_PARAGRAPH) {
      paragraphs.push([sentence]);
    } else {
      last.push(sentence);
    }
  });
  return paragraphs;
}

/** Index des Satzes, der zur Zeit `t` läuft (oder zuletzt lief), sonst -1. */
export function sentenceAt(paragraphs: readonly TranscriptSentence[][], t: number): number {
  let found = -1;
  for (const p of paragraphs) {
    for (const s of p) {
      if (s.start > t) return found;
      found = s.index;
    }
  }
  return found;
}

/** Signaturwörter aus der Analyse (`"a, b, c"`), höchstens `max`. */
export function speechKeywords(signatur: string, max = 5): string[] {
  return signatur
    .split(',')
    .map((w) => w.trim())
    .filter(Boolean)
    .slice(0, max);
}
