/**
 * Die Bausteine, die jede Bearbeitungs-Weiche (Sharepic, Social-Post)
 * braucht, bevor sie einen Turn an sich zieht: einen ADRESSATEN und ein Verb,
 * das wirklich am Nomen steht.
 *
 * Beta-Audit 30.09.2026: jede der Weichen fragte nur „gibt es im Thread
 * irgendwo so ein Artefakt?" und dann nach einem Verb und einem Nomen irgendwo
 * in der Nachricht. So wurde „Zeig mir den Text des Beschlusses" Tage nach
 * einem Sharepic zur Sharepic-Bearbeitung.
 *
 * Blatt ohne schwere Importe, damit Klassifikator und Router es teilen.
 */

/** Die Artefakte, die eine Bearbeitungs-Weiche im Chat ändern kann. */
export type EditableArtifact =
  'sharepic' | 'social_post' | 'image' | 'document' | 'sheet' | 'presentation' | 'site';

/**
 * Welche Werkzeug-Schritte ein Artefakt BAUEN oder BEARBEITEN. Die Bearbeitungen
 * stehen mit drin: eine Sharepic- oder Post-Korrektur speichert nur ihren Schritt
 * und keine neuen Varianten — ohne sie bräche die zweite Korrektur in Folge
 * („Zeile 2 kürzer", dann „und grüner") am Adressaten ab.
 */
const EDITABLE_BY_TOOL: Readonly<Record<string, EditableArtifact>> = {
  sharepic: 'sharepic',
  edit_sharepic: 'sharepic',
  edit_sheet: 'sheet',
  edit_presentation: 'presentation',
  edit_document_text: 'document',
  sharepic_edit: 'sharepic',
  social_post: 'social_post',
  social_post_edit: 'social_post',
  create_document: 'document',
  create_sheet: 'sheet',
  create_presentation: 'presentation',
  // `sites_lesen` auch: „Welche Visitenkarten habe ich?“, dann „nimm bei der zweiten …“.
  sites_lesen: 'site',
  site_anlegen: 'site',
  site_form_anlegen: 'site',
  site_bearbeiten: 'site',
  site_neu_aufbauen: 'site',
};

/**
 * Bearbeitungen, die KEINEN Werkzeug-Schritt speichern, sondern nur ihren
 * Intent: `modify_doc` antwortet mit Text und einer Bestätigungskarte,
 * `edit_sheet` schickt Editor-Operationen. Ohne sie bräche „kürz den zweiten
 * Absatz", dann „und ergänz einen Abschnitt zu Kosten" am Adressaten ab (#3941).
 */
const EDITABLE_BY_INTENT: Readonly<Record<string, EditableArtifact>> = {
  modify_doc: 'document',
  edit_sheet: 'sheet',
};

/**
 * Was der Assistenz-Turn DIREKT vor diesem gebaut oder bearbeitet hat.
 *
 * Eine Liste statt eines Schalters pro Art: `last_tool_context` und
 * `last_tool_context` ist Dauerzustand — er überschreibt erst das
 * nächste Artefakt —, und die Frage „kam das gerade eben?" stellt jede Weiche
 * gleich. Die Schritte genügen: der Post taucht in `lastTurnArtifacts()`
 * gar nicht auf (die Artefakt-Liste kennt nur Bild, Sharepic, Dokumente),
 * und das Sharepic steht dort nur, wenn sein `sharepic`-Schritt Varianten trägt.
 */
export function priorTurnEditables(
  artifacts: ReadonlyArray<{ kind: string }>,
  steps: ReadonlyArray<{ toolName: string; result?: Record<string, unknown>; ok?: false }>,
  intent: string | null = null
): EditableArtifact[] {
  const found = new Set<EditableArtifact>();
  for (const a of artifacts) {
    if (
      a.kind === 'sharepic' ||
      a.kind === 'image' ||
      a.kind === 'document' ||
      a.kind === 'sheet' ||
      a.kind === 'presentation'
    ) {
      found.add(a.kind);
    }
  }
  for (const step of steps) {
    const kind = EDITABLE_BY_TOOL[step.toolName];
    if (kind && producedSomething(step)) found.add(kind);
  }
  const byIntent = intent ? EDITABLE_BY_INTENT[intent] : null;
  if (byIntent) found.add(byIntent);
  return [...found];
}

/**
 * Hat der Schritt wirklich etwas gebaut? Ein abgelehntes Sharepic speichert
 * seinen Schritt trotzdem — mit `{ variants: [] }`, weil der Turn eine
 * Absage-Antwort trägt —, und ohne diese Prüfung machte er den NÄCHSTEN Turn
 * zum Adressaten des alten Sharepics („Kürz den Text" über eine
 * Pressemitteilung). Dieselben Kriterien wie die Leser der Artefakte:
 * `artifactFromMessageMetadata` (Varianten) und `findSocialPost` (`postId` +
 * Text). Die Bearbeitungs-Dienste speichern ihren Schritt nur bei Erfolg.
 */
function producedSomething(step: {
  toolName: string;
  result?: Record<string, unknown>;
  ok?: false;
}): boolean {
  if (step.ok === false) return false;
  const r = step.result;
  if (step.toolName === 'sharepic' || step.toolName === 'edit_sharepic')
    return Array.isArray(r?.variants) && r.variants.length > 0;
  if (step.toolName === 'social_post') return r?.postId != null && typeof r.text === 'string';
  if (
    step.toolName === 'edit_sheet' ||
    step.toolName === 'edit_presentation' ||
    step.toolName === 'edit_document_text'
  )
    return r?.ok === true;
  return true;
}

// Der Auftrag nennt das Dokument bzw. die Tabelle mit bestimmtem Artikel oder
// Possessiv: „kürz das Dokument", „den Text im Dokument", „in der Tabelle".
// Ein unbestimmtes „füg eine Tabelle ein" bestellt etwas Neues und meint die
// alte Tabelle nicht.
const DEFINITE_TARGET_DET =
  '(?:d(?:as|ie|er|en|em|es)|im|ins|diese[snrm]?|mein\\p{L}*|unser\\p{L}*)\\s+(?:\\p{L}+\\s+)?';
// Vor dem Gattungsnomen nennen auch Verschmelzungen das Artefakt: „Zurück zur
// Tabelle: füg …" (live 08.11.2026). Vor einem Titelwort nicht: „zum Radverkehr"
// ist ein Thema, kein Verweis auf den Antrag „Radverkehr".
const DEFINITE_NOUN_DET =
  '(?:d(?:as|ie|er|en|em|es)|im|ins|zur|zum|vom|beim|am|diese[snrm]?|mein\\p{L}*|unser\\p{L}*)\\s+(?:\\p{L}+\\s+)?';
const DOCUMENT_TARGET_RE = new RegExp(
  `(?<!\\p{L})${DEFINITE_NOUN_DET}(?:text)?dokument(?:e?s)?(?!\\p{L})`,
  'iu'
);
const SHEET_TARGET_RE = new RegExp(
  `(?<!\\p{L})${DEFINITE_NOUN_DET}(?:tabelle|kalkulation|sheet)(?!\\p{L})`,
  'iu'
);

/**
 * Nennt der Auftrag das Artefakt beim Titel — ganz, oder ein Titelwort mit
 * bestimmtem Artikel: „Kürze in dem Antrag von vorhin die Begründung" nach
 * „Antrag für einen autofreien Sonntag" (Korpus `golden-doc-at-depth#11`).
 */
function namesTitle(order: string, title: string | null): boolean {
  const t = title?.trim().toLowerCase() ?? '';
  if (t.length < 4) return false;
  if (order.toLowerCase().includes(t)) return true;
  return t
    .split(/[^\p{L}\d]+/u)
    .filter((w) => w.length >= 5)
    .some((w) => new RegExp(`(?<!\\p{L})${DEFINITE_TARGET_DET}${w}(?!\\p{L})`, 'iu').test(order));
}

/**
 * Der Auftrag nennt das Dokument: „das Dokument", „den Text im Dokument" oder
 * seinen Titel. Tier 2.7 bearbeitete bis #3941 das letzte Dokument des Threads
 * auf ein einzelnes Verb hin — zehn Turns später wurde „Verbesser meine
 * Formulierung: …" zu `modify_doc`.
 */
export function namesDocumentTarget(order: string, title: string | null): boolean {
  return DOCUMENT_TARGET_RE.test(order) || namesTitle(order, title);
}

/** Der Auftrag nennt die Tabelle: „die Tabelle", „in der Tabelle" oder ihren Titel. */
export function namesSheetTarget(order: string, title: string | null): boolean {
  return SHEET_TARGET_RE.test(order) || namesTitle(order, title);
}

const LOOP_ARTIFACT_TARGET_RE = {
  sheet: SHEET_TARGET_RE,
  // „Mach Folie 3 kürzer": eine nummerierte Folie braucht keinen Artikel.
  presentation: new RegExp(
    `(?<!\\p{L})(?:${DEFINITE_NOUN_DET}(?:präsentation|praesentation|folien?|deck)(?!\\p{L})|folien?\\s+\\d)`,
    'iu'
  ),
  explainable: new RegExp(
    `(?<!\\p{L})${DEFINITE_NOUN_DET}(?:explainable|erklärseite|erklaerseite)(?!\\p{L})`,
    'iu'
  ),
} as const;

export type LoopEditableKind = keyof typeof LOOP_ARTIFACT_TARGET_RE;

/**
 * Welches vorhandene Artefakt mit Loop-Werkzeugen der Auftrag mit bestimmtem
 * Artikel nennt („in der Tabelle", „auf der Folie"), sonst null.
 */
export function namedLoopArtifact(order: string): LoopEditableKind | null {
  for (const [kind, re] of Object.entries(LOOP_ARTIFACT_TARGET_RE)) {
    if (re.test(order)) return kind as LoopEditableKind;
  }
  return null;
}

/** Die Stelle, an der ein Muster greift — Anfang und Ende im Text. */
interface Span {
  start: number;
  end: number;
  word: string;
}

function spans(text: string, pattern: RegExp): Span[] {
  const flags = pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`;
  return [...text.matchAll(new RegExp(pattern.source, flags))].map((m) => ({
    start: m.index ?? 0,
    end: (m.index ?? 0) + m[0].length,
    word: m[0],
  }));
}

/**
 * Steht ein Verb am Nomen — im selben Satz und höchstens `maxGap` Zeichen
 * davon, in beiden Wortstellungen („mach den Text kürzer", „Zeile 2 kürzer")?
 *
 * „Irgendwo in der Nachricht" war die Regel bis zum Beta-Audit 30.09.2026, und
 * sie paarte Wörter aus verschiedenen Sätzen. `accept` darf ein Paar noch
 * ablehnen (etwa ein schwaches Verb an einem Allerweltsnomen).
 */
export function verbNearNoun(
  text: string,
  verb: RegExp,
  noun: RegExp,
  opts: { maxGap?: number; accept?: (verb: string, noun: string, clause: string) => boolean } = {}
): boolean {
  const maxGap = opts.maxGap ?? 30;
  const verbs = spans(text, verb);
  if (verbs.length === 0) return false;
  const nouns = spans(text, noun);
  for (const v of verbs) {
    for (const n of nouns) {
      const gap =
        v.end <= n.start
          ? text.slice(v.end, n.start)
          : n.end <= v.start
            ? text.slice(n.end, v.start)
            : '';
      if (gap.length > maxGap || /[.!?\n]/.test(gap)) continue;
      if (
        opts.accept &&
        !opts.accept(v.word, n.word, clauseAround(text, Math.min(v.start, n.start)))
      ) {
        continue;
      }
      return true;
    }
  }
  return false;
}

/** Der Satz, in dem die Stelle `at` steht. */
function clauseAround(text: string, at: number): string {
  const before = text.slice(0, at);
  const start =
    Math.max(
      before.lastIndexOf('.'),
      before.lastIndexOf('!'),
      before.lastIndexOf('?'),
      before.lastIndexOf('\n')
    ) + 1;
  const rest = text.slice(at);
  const endRel = rest.search(/[.!?\n]/);
  return text.slice(start, endRel < 0 ? text.length : at + endRel);
}

// Frage ÜBER das Bearbeiten statt Auftrag dazu: „Wie mache ich gute Posts?",
// „Was sind gute Überschriften für Instagram?". Die höfliche Bitte in Frageform
// („Kannst du die Überschrift kürzen?") beginnt nicht mit einem Fragewort und
// bleibt ein Auftrag; „Wie wäre es mit einem anderen Bild?" ist ein Vorschlag
// und bleibt es ebenfalls.
const HOW_TO_QUESTION_RE =
  /^\s*(?:und\s+)?(?:was|wie|wer|warum|wieso|weshalb|welche[rsnm]?|wann|wo|woran|wodurch|gibt\s+es)(?!\p{L})(?!\s+w(?:ä|ae)re?\s+es|\s+w(?:ä|ae)r'?s)/iu;

/** Eine Frage über das Artefakt oder das Bearbeiten, kein Auftrag. */
export function isQuestionAboutEditing(text: string): boolean {
  return text.includes('?') && HOW_TO_QUESTION_RE.test(text);
}
