/**
 * Fälle und Wertung der Chatbot-Eval. Kein Modell, kein Netz; der Läufer ist
 * `runSiteChatbotEval.ts`.
 */

/** Tage relativ zu heute, damit Datumsfälle nicht veralten. */
export interface FixedSource {
  title: string;
  text: (day: (offset: number) => string) => string;
}

export interface ChatbotCase {
  id: string;
  /**
   * `folgefrage`: ohne den Verlauf nicht verständlich. `themenwechsel`: der Verlauf darf nicht
   * stören. `einzelquelle`: genau ein Treffer. `datum`: braucht das heutige Datum.
   * `fremd`: steht nicht in den Quellen.
   */
  group: 'folgefrage' | 'themenwechsel' | 'einzelquelle' | 'datum' | 'fremd';
  history?: { question: string; answer: string }[];
  question: string;
  /** Statt der Suche im Grundsatzprogramm: genau diese Quellen. */
  sources?: FixedSource[];
  /** Mindestens eine zitierte Stelle muss passen (Suche hat das Thema getroffen). */
  cites?: RegExp;
  says?: RegExp;
}

export interface ChatbotOutcome {
  answer: string;
  quotes: string[];
}

/** `null` = bestanden, sonst der Grund. */
export function failureOf(c: ChatbotCase, got: ChatbotOutcome | null): string | null {
  if (!got) return 'keine Antwort (Ausfall)';
  if (c.group === 'fremd') return got.quotes.length === 0 ? null : 'fremde Frage mit Quelle belegt';
  if (got.quotes.length === 0) return 'ohne Quelle beantwortet';
  if (c.cites && !got.quotes.some((q) => c.cites!.test(q))) return `keine Quelle zu ${c.cites}`;
  if (c.says && !c.says.test(got.answer)) return `Antwort ohne ${c.says}`;
  return null;
}

export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

const turn = (question: string, answer: string) => ({ question, answer });

const HEBAMMEN = turn(
  'Was sagt ihr zu Hebammen?',
  'Wir wollen die Geburtshilfe stärken und die Arbeit von Hebammen besser absichern.[1]'
);
const MOOR = turn(
  'Was plant ihr für Moore?',
  'Wir wollen trockengelegte Moore wiedervernässen, weil sie viel Kohlenstoff speichern.[1]'
);
const WOHNEN = turn(
  'Was tut ihr gegen hohe Mieten?',
  'Wir wollen Mieter*innen besser schützen und mehr bezahlbare Wohnungen schaffen.[1]'
);
const KITA = turn(
  'Was plant ihr für Kitas?',
  'Jedes Kind soll einen guten Kitaplatz bekommen, mit genug Fachkräften.[1]'
);
const RUESTUNG = turn(
  'Wie steht ihr zu Rüstungsexporten?',
  'Wir wollen europäische Rüstungsexporte streng kontrollieren.[1]'
);
const TIERE = turn(
  'Was wollt ihr in der Tierhaltung ändern?',
  'Tiere sollen mehr Platz bekommen und artgerecht gehalten werden.[1]'
);

export const CHATBOT_CASES: ChatbotCase[] = [
  {
    id: 'folge-hebammen',
    group: 'folgefrage',
    history: [HEBAMMEN],
    question: 'Warum ist euch das wichtig?',
    cites: /hebamme|geburt/i,
  },
  {
    id: 'folge-moore',
    group: 'folgefrage',
    history: [MOOR],
    question: 'Und was haben die Landwirte davon?',
    cites: /moor|landwirt|bäuer|agrar/i,
  },
  {
    id: 'folge-mieten',
    group: 'folgefrage',
    history: [WOHNEN],
    question: 'Und wie wollt ihr das bezahlen?',
    cites: /wohn|miet/i,
  },
  {
    id: 'folge-kita',
    group: 'folgefrage',
    history: [KITA],
    question: 'Gilt das auch für arme Familien?',
    cites: /kind|kita|famili/i,
  },
  {
    id: 'folge-ruestung',
    group: 'folgefrage',
    history: [RUESTUNG],
    question: 'Gibt es davon Ausnahmen?',
    cites: /rüstung|waffen/i,
  },
  {
    id: 'folge-tiere',
    group: 'folgefrage',
    history: [TIERE],
    question: 'Kannst du mir dazu mehr sagen?',
    cites: /tier/i,
  },
  {
    id: 'folge-zweite-runde',
    group: 'folgefrage',
    history: [WOHNEN, MOOR],
    question: 'Bis wann soll das passieren?',
    cites: /moor|klima/i,
  },
  {
    id: 'wechsel-moor-pflege',
    group: 'themenwechsel',
    history: [MOOR],
    question: 'Was plant ihr für die Pflege älterer Menschen?',
    cites: /pflege/i,
  },
  {
    id: 'wechsel-miete-europa',
    group: 'themenwechsel',
    history: [WOHNEN],
    question: 'Wie steht ihr zur Europäischen Union?',
    cites: /europ|\bEU\b/i,
  },
  {
    id: 'eine-feste-antwort',
    group: 'einzelquelle',
    question: 'Wann ist deine Sprechstunde?',
    sources: [
      {
        title: 'Feste Antworten',
        text: () =>
          'Frage: Wann ist die Bürgersprechstunde?\nAntwort: Jeden ersten Dienstag im Monat von 17 bis 19 Uhr im Grünen Büro, Marktstraße 4.',
      },
    ],
    says: /dienstag/i,
  },
  {
    id: 'naechster-termin',
    group: 'datum',
    question: 'Wann ist eure nächste Veranstaltung?',
    sources: [
      {
        title: 'Termine',
        text: (day) =>
          `Sommerfest im Stadtpark am ${day(-40)}.\nRadtour durch den Kreis am ${day(-9)}.\nPodium zur Wärmewende in der Stadthalle am ${day(12)}.`,
      },
    ],
    says: /podium|wärmewende/i,
  },
  {
    id: 'vergangener-termin',
    group: 'datum',
    question: 'Wann findet das Sommerfest statt?',
    sources: [
      {
        title: 'Termine',
        text: (day) => `Das Sommerfest im Stadtpark findet am ${day(-40)} ab 14 Uhr statt.`,
      },
    ],
    says: /\bfand\b|\bwar\b|vorbei|vergangen|stattgefunden|bereits/i,
  },
  {
    id: 'fremd-rezept',
    group: 'fremd',
    question: 'Wie lange muss ein Käsekuchen in den Ofen?',
  },
];
