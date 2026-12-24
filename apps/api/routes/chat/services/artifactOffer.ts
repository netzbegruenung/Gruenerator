/**
 * Das eine Angebot am Ende einer Antwort („Soll ich daraus eine Präsentation
 * machen?") und das knappe „ja" danach (#4367).
 *
 * Welches Angebot passt, entscheidet der Server, nicht das Modell: das Rezept,
 * das den Text geformt hat, bestimmt die Art. Ohne feste Art baute „ja gern"
 * nichts, oder das Modell erfand Vorlagen, die es nicht gibt (Live-Test
 * 10.10.2026). So steht fest, was angeboten werden darf: der Prompt bekommt
 * die Art, die Nachricht speichert sie (`metadata.offer`), und der nächste
 * Turn liest sie als `lastTurnOffer`.
 *
 * Ob und wie das Modell anbietet, ist dagegen seine Sache. Bis 06.11.2026
 * verlangte der Prompt „genau EINE kurze Rückfrage" mit vorgegebenem Wortlaut.
 * Gemma 4 31B schrieb daraufhin eine längere Frage, hielt sie für einen
 * Regelverstoß und „korrigierte" sie endlos („– korrigiert: …", „– ich halte
 * mich an die Regel: …"). Seitdem ist das Angebot freiwillig, frei formuliert
 * und nur an zwei Dinge gebunden: es nennt die Art beim Namen und steht in
 * Ich-Form, damit `offerToRecord` es wiedererkennt. Hat der Thread die Art
 * schon, entfällt es ganz.
 */

import { SKILLS } from '@gruenerator/shared/agents';
import { isAllowed } from '@gruenerator/shared/products';

import {
  creationOrderPattern,
  EXISTING_SHAREPIC_DET_SRC,
  hasExplicitSharepicWord,
  SHAREPIC_NOUN_SRC,
} from '../../../agents/langgraph/ChatGraph/nodes/fastPathGuards.js';
import { CURRENT_PRODUCT } from '../../../config/product.js';
import { vorlagenOfferNote } from '../agents/vorlagenTools.js';

import { compoundGenerationKind } from './agenticLoop/routing.js';
import { ARTIFACT_KINDS, artifactKind, type ArtifactKindId } from './artifactKindRegistry.js';
import { FIRST_PERSON_OFFER_RE, sentences } from './offerPhrasing.js';

import type { ChatGraphState } from '../../../agents/langgraph/ChatGraph/types.js';

/** Rezept-Kategorie → angebotene Art. Was fehlt, bekommt kein Angebot. Eine
 *  `Map` statt eines Objekts: die Mentions angelernter Textformen wählen
 *  Nutzer*innen selbst, und „constructor" fände in einem Objekt-Literal einen
 *  geerbten Eintrag. */
const OFFER_BY_CATEGORY: ReadonlyMap<string, ArtifactKindId> = new Map([
  ['social', 'sharepic'],
  ['presse', 'document'],
  ['dokumente', 'document'],
]);

/** Ausnahmen innerhalb einer Kategorie: ein Reel ist Video, eine
 *  Reisekostenabrechnung ein Formular, ein Sprechzettel wird vorgetragen. */
const OFFER_BY_MENTION: ReadonlyMap<string, ArtifactKindId | null> = new Map([
  ['reel', null],
  ['reisekosten-nrw', null],
  ['reisekosten-nrw-vorbereiten', null],
  ['sprechzettel', 'presentation'],
]);

function offerForMention(mention: string): ArtifactKindId | null {
  const key = mention.toLowerCase();
  if (OFFER_BY_MENTION.has(key)) return OFFER_BY_MENTION.get(key) ?? null;
  const category = SKILLS.find((s) => s.mention.toLowerCase() === key)?.skillCategory;
  return (category && OFFER_BY_CATEGORY.get(category)) || null;
}

/** Die Art, die nach einem Text dieser Rezepte angeboten wird — das erste
 *  Rezept mit einem Angebot gewinnt, damit es nie zwei Rückfragen gibt. */
export function offerKindForRecipes(mentions: readonly string[]): ArtifactKindId | null {
  for (const mention of mentions) {
    const kind = offerForMention(mention);
    if (kind) return kind;
  }
  return null;
}

const OFFER_EXAMPLE: Readonly<Record<ArtifactKindId, string>> = {
  sharepic: 'Soll ich daraus ein Sharepic machen?',
  presentation: 'Soll ich daraus eine Präsentation machen?',
  sheet: 'Soll ich daraus eine Tabelle machen?',
  board: 'Soll ich daraus ein Board machen?',
  pdf: 'Soll ich daraus ein PDF machen?',
  explainable: 'Soll ich daraus ein Explainable machen?',
  document: 'Soll ich daraus ein Dokument machen, das du bearbeiten und teilen kannst?',
};

/**
 * Der freiwillige Angebots-Hinweis für den Prompt, oder ''. Hängt an jeder
 * Stelle, an der ein Rezept in den Prompt kommt (Einzeldurchlauf, Loop
 * einheitlich und geteilt).
 *
 * Nach einem Social-Post gewinnt die Vorlagen-Galerie (`vorlagenOfferNote`):
 * aus einer Vorlage wird mit einem Klick ein Sharepic mit dem Text. Das
 * Sharepic-Angebot ist der Rückfall, wenn es für das Land keine Vorlagen gibt
 * oder ein Agent sie abgeschaltet hat — und entfällt, wenn die Galerie in
 * diesem Turn schon gezeigt wurde.
 *
 * Es entfällt auch, wenn der Thread die Art schon hat (`threadArtifacts`, die
 * jüngsten Artefakte aus den letzten Nachrichten). Bis 06.11.2026 hiess es hier
 * nur „in diesem Turn noch kein …": ein Sharepic von vor zwei Nachrichten
 * zählte nicht, und das Modell bot es nach dem nächsten Post erneut an.
 */
export function offerNote(
  state: Pick<
    ChatGraphState,
    'userLocale' | 'activeRole' | 'vorlagenShown' | 'enabledTools' | 'threadArtifacts'
  >,
  recipeMentions: readonly string[]
): string {
  const vorlagen = vorlagenOfferNote(state, recipeMentions);
  if (vorlagen) return vorlagen;
  const kind = offerKindForRecipes(recipeMentions);
  if (!kind) return '';
  if (kind === 'sharepic' && state.vorlagenShown?.length) return '';
  const toolName = artifactKind(kind).loopToolName;
  if (state.enabledTools?.[toolName] === false) return '';
  if (!isAllowed(CURRENT_PRODUCT.chatTools, toolName)) return '';
  if (state.threadArtifacts?.some((artifact) => artifact.kind === kind)) return '';
  const label = artifactKind(kind).label;
  return `\n\nABSCHLUSS (freiwillig): Passt es zum fertigen Text, darfst du zum Schluss ein Angebot machen, etwa: „${OFFER_EXAMPLE[kind]}" Wie du es formulierst, ist dir überlassen — als Frage oder als kurzer Satz in Ich-Form. Nenne dabei „${label}", sonst kann ein „ja" darauf nichts bauen. Biete es nur einmal an, und lass es weg, wenn in diesem Turn schon etwas daraus erstellt wurde oder du erst etwas klären musst.`;
}

/** Der letzte Satz, der eine Frage ist — dort steht das Angebot. */
function lastQuestion(text: string): string | null {
  return (
    sentences(text)
      .map((match) => match[0])
      .filter((sentence) => sentence.trimEnd().endsWith('?'))
      .at(-1) ?? null
  );
}

/** Die letzten zwei Sätze des Schlussabsatzes, die ein Angebot in Ich-Form
 *  machen — auch ohne Fragezeichen: „Ich kann dir … erstellen. Gib mir einfach
 *  Bescheid, ob ich das übernehmen soll!" (live 15.10.2026). Nur das Ende zählt:
 *  ohne Leerzeile ist der Schlussabsatz die ganze Antwort, und ein „ich kann"
 *  mitten darin ist kein Angebot. */
function closingOfferSentences(text: string): string[] {
  const last =
    text
      .trim()
      .split(/\n\s*\n/)
      .at(-1) ?? '';
  return sentences(last)
    .map((match) => match[0].trim())
    .filter((sentence) => sentence.length > 0)
    .slice(-2)
    .filter((sentence) => FIRST_PERSON_OFFER_RE.test(sentence));
}

/** Arten, deren „ja" auf eine Rückfrage `tier2_artifact_question_accept` als
 *  Bearbeitung des vorhandenen Artefakts nimmt. */
export const QUESTION_EDITABLE_KINDS: readonly ArtifactKindId[] = [
  'sheet',
  'presentation',
  'explainable',
];

/**
 * Was in `metadata.offer` gespeichert wird: die Art nur, wenn das Angebot am
 * Ende der Antwort sie wirklich nennt und der Turn sie nicht schon gebaut hat.
 * Sonst baute ein „ja" etwas, das niemand angeboten hat.
 *
 * Das Angebot steht in der letzten Frage oder, ohne Fragezeichen, im
 * Schlussabsatz mit einer Angebotswendung. Welche Art es ist:
 *  - die des Rezepts, wenn das Angebot ihr Label nennt (die vorgegebene
 *    Rückfrage aus `offerNote`);
 *  - ohne Rezept das noch offene Angebot des Turns davor: eine Überarbeitung
 *    („mach den zweiten Absatz kürzer") lädt kein Rezept, wiederholt aber die
 *    Rückfrage — ohne Übertrag lief das „ja" danach ins Leere;
 *  - sonst die Art, deren ERSTELLUNG das Angebot formuliert — dasselbe Prädikat
 *    wie für einen Auftrag (`compoundGenerationKind`). Die Prompt-Regeln
 *    (`NO_GRAPHICS_DENIAL_RULE`, `NO_HANDMADE_FILE_NOTE`) lassen das Modell
 *    auch ohne Rezept anbieten, und deren „ja" lief bis 15.10.2026 ins Leere.
 *    Ein Angebot, das ein vorhandenes Artefakt nur ändert („Soll ich die
 *    Tabelle um eine Spalte ergänzen?"), ist keine Erstellung und bleibt
 *    ungespeichert.
 */
/**
 * Ein Sharepic, das ein Angebot erstellen will: ein Erstell-Verb am Nomen, wie
 * im Bestell-Prädikat, aber im Fenster des ganzen Satzes statt 40 Zeichen.
 */
const SHAREPIC_OFFER_ORDER = creationOrderPattern(
  // Ein bestimmter oder besitzanzeigender Artikel am Nomen meint ein
  // vorhandenes Sharepic („das Sharepic heller machen"), und ein „ja" darauf
  // darf kein zweites bauen. Nur am Nomen, das das Verb trifft: „aus der
  // Infografik ein Sharepic erstellen" bietet ein neues an. „das als Sharepic"
  // ist der Stoff, nicht das Sharepic.
  `(?<!\\b(?:${EXISTING_SHAREPIC_DET_SRC})\\s+(?:(?!als\\s)[a-zäöüß-]+\\s+)?)(?:${SHAREPIC_NOUN_SRC})`,
  {
    extraVerbs: 'kreier|bastel',
    forward: 200,
  }
);

/**
 * Die Art, die ein Angebot in Ich-Form neu anbietet.
 *
 * Für das Sharepic liest das Bestell-Prädikat (`asksForSharepic`) zu eng. Es
 * verlangt das Verb höchstens 40 Zeichen vom Nomen, endet an jedem Punkt und
 * gibt einem genannten Post den Vortritt. Für einen Auftrag hat das seinen
 * Grund: „Erstelle einen Post mit Sharepic" ist ein Schreibauftrag, und eine
 * dort erkannte Art baut `forceCompoundGeneration` garantiert. Ein Angebot
 * folgt aber dem fertigen Post, nennt ihn („ein Sharepic zum Post"), trägt
 * Abkürzungen („ggf.") und stellt das Verb ans Satzende („… mit dem Hinweis
 * auf den Bauausschuss am 19.11.2026 erstellen?"). Solche Angebote blieben
 * ungespeichert, und das „ja" darauf baute nichts (#5412).
 *
 * Der Satz kommt aus `sentences()`, ein Punkt darin ist also kein Satzende. Die
 * Wächter bleiben: Zitat, Verneinung und Meta-Frage fängt
 * `hasExplicitSharepicWord` ab, das Verb am Nomen ein „Soll ich dir erklären,
 * was ein gutes Sharepic ausmacht?". Den Artikel am Nomen prüft
 * `SHAREPIC_OFFER_ORDER`.
 *
 * Die übrigen Arten lesen weiter das Bestell-Prädikat. Für sie ist kein
 * solches Angebot aufgefallen.
 */
const SHAREPIC_WORDS = new RegExp(`\\b(?:${SHAREPIC_NOUN_SRC})\\b`, 'gi');

function offeredKind(sentence: string): ArtifactKindId | null {
  if (!hasExplicitSharepicWord(sentence)) return compoundGenerationKind('produktion', sentence);
  // Eine andere Art, die das Verb trifft, geht vor: „eine Tabelle mit allen
  // Sharepics erstellen" bietet die Tabelle an. Das Bestell-Prädikat prüft das
  // Sharepic zuerst, deshalb fragt es hier ohne die Sharepic-Wörter, mit
  // seinen Wächtern für Verneinung und Meta-Frage.
  const other = compoundGenerationKind('produktion', sentence.replace(SHAREPIC_WORDS, 'Inhalt'));
  if (other) return other;
  return SHAREPIC_OFFER_ORDER.test(sentence.replaceAll('.', ' ')) ? 'sharepic' : null;
}

export function offerToRecord(opts: {
  recipeMentions: readonly string[];
  text: string;
  producedArtifact: boolean;
  pendingOffer?: ArtifactKindId | null;
  /** Arten, die der Thread schon hat. Ein frei formuliertes Angebot dafür
   *  („Soll ich daraus eine neue Folie machen?" neben einem Deck) kann
   *  Bearbeiten wie Neubauen meinen — das „ja" darauf nimmt
   *  `tier2_artifact_question_accept`, nicht der Neubau. Gilt nur für die Arten,
   *  die dieser Zweig bearbeiten kann (`QUESTION_EDITABLE_KINDS`); bei allen
   *  anderen liefe das „ja" sonst ins Leere. */
  threadKinds?: readonly string[];
}): { kind: ArtifactKindId } | null {
  if (opts.producedArtifact) return null;
  const question = lastQuestion(opts.text);
  const offers = closingOfferSentences(opts.text);
  const passages = [question, ...offers].filter((p): p is string => p != null);
  if (passages.length === 0) return null;
  // „Soll ich dir passende Sharepic-Vorlagen zeigen?" nennt das Sharepic, ist
  // aber das Galerie-Angebot — dessen „ja" nimmt `acceptsVorlagenOffer` an.
  if (passages.some((p) => p.toLowerCase().includes('vorlage'))) return null;
  const expected = offerKindForRecipes(opts.recipeMentions) ?? opts.pendingOffer ?? null;
  if (expected) {
    const label = artifactKind(expected).label.toLowerCase();
    if (passages.some((p) => p.toLowerCase().includes(label))) return { kind: expected };
  }
  // Ohne Rezept zählt nur ein Angebot in Ich-Form.
  const ownOffers = [question, ...offers].filter(
    (p): p is string => p != null && FIRST_PERSON_OFFER_RE.test(p)
  );
  for (const passage of ownOffers) {
    const kind = offeredKind(passage);
    if (!kind) continue;
    const editable = QUESTION_EDITABLE_KINDS.includes(kind) && opts.threadKinds?.includes(kind);
    return editable ? null : { kind };
  }
  return null;
}

/** `metadata.offer` zurückgelesen — nur bekannte Arten, alles andere ist null. */
export function parseRecordedOffer(raw: unknown): ArtifactKindId | null {
  const kind = (raw as { kind?: unknown } | null | undefined)?.kind;
  return ARTIFACT_KINDS.some((k) => k.id === kind) ? (kind as ArtifactKindId) : null;
}

/**
 * Eine Zusage ohne eigenen Gegenstand: „ja", „ja gern", „ok, mach das",
 * „bitte". Am Ende verankert, damit „ja, aber kürzer" eine Änderung bleibt und
 * kein Auftrag für das angebotene Artefakt wird. Ohne „super", „gut", „danke":
 * „super, danke" schließt ab, es bestellt nichts.
 */
const OFFER_ACCEPT =
  /^\s*(?:(?:ja|jo|jep|jap|yes|gerne?|klar|na klar|ok(?:ay)?|okey|bitte|unbedingt|auf jeden fall|sehr|mach(?:e|'?s)?|leg los|los|das|es|mal|doch|dann)(?:[\s,!.]+|$))+$/iu;

export function acceptsOffer(userText: string): boolean {
  const text = userText.trim();
  return text.length > 0 && text.length <= 60 && OFFER_ACCEPT.test(text);
}

const OFFER_TOPIC_MAX_CHARS = 2000;

/** Worum das Artefakt gehen soll: die vorige Antwort ohne ihr Angebot. Das
 *  steht als Satz in Ich-Form am Schluss („Wenn du magst, mache ich daraus ein
 *  Sharepic.") oder, wie früher vorgegeben, als letzte Frage. */
export function offerTopic(lastAssistantText: string): string {
  const offer = closingOfferSentences(lastAssistantText).at(-1) ?? lastQuestion(lastAssistantText);
  const body = offer
    ? lastAssistantText.slice(0, lastAssistantText.lastIndexOf(offer))
    : lastAssistantText;
  return body.trim().slice(0, OFFER_TOPIC_MAX_CHARS);
}
