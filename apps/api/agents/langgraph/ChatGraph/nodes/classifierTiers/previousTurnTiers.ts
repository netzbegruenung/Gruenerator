/**
 * Tier 2: turns that say nothing on their own and continue the previous one —
 * accept its offer, answer its question, go on with its tool work.
 */

import { isUserNotebookId } from '../../../../../config/notebookCollectionMap.js';
import {
  isReferentialFollowup,
  looksLikeUnsourcedWritingOrder,
} from '../../../../../routes/chat/services/agenticLoop/routing.js';
import { artifactKind } from '../../../../../routes/chat/services/artifactKindRegistry.js';
import {
  QUESTION_EDITABLE_KINDS,
  acceptsOffer,
  offerTopic,
} from '../../../../../routes/chat/services/artifactOffer.js';
import { looksLikeNotebookWriteAsk } from '../../../../../routes/chat/services/notebookToolAsk.js';
import { isSharepicEditInstruction } from '../../../../../routes/chat/services/sharepicEditHeuristics.js';
import { recordDecision } from '../../../../../utils/decisionJournal.js';
import { createLogger } from '../../../../../utils/logger.js';
import {
  ANSWER_REPEAT_PATTERN,
  DOC_MODIFY_PATTERN,
  EXPLICIT_WEB_SEARCH_PATTERN,
  extractMessageText,
  hasImageEditVerb,
  isImageEditInstruction,
  isImageRegenRequest,
} from '../classifierHeuristics.js';
import { CREATION_VERB_RE } from '../fastPathGuards.js';
import { GENERATION_SIGNAL } from '../generationResolver.js';

import { docFollowUpAddressed } from './threadArtifactTiers.js';

import type { ChatGraphState } from '../../types.js';
import type { TierDecision, TurnFacts } from './turnFacts.js';

const log = createLogger('ChatGraph:Classifier');

// „ja dann mach das", „mach weiter" — eine Bestätigung ohne eigenen
// Gegenstand. `isReferentialFollowup` schließt sie aus, weil „mach" ein
// Erstellverb ist; ohne Objekt erstellt sie aber nichts.
const BARE_CONFIRMATION =
  /^\s*(?:(?:ja|ok(?:ay)?|gut|genau)[\s,!.]*)?(?:dann\s+)?(?:bitte\s+)?mach(?:e|'?s)?(?:\s+(?:das|es|weiter|mal))?(?:\s+bitte)?[\s!.]*$/iu;

// `isReferentialFollowup` erkennt nur die EIN-Wort-Höflichkeit; „super,
// danke!" käme durch.
const THANKS = /(?<!\p{L})(?:danke\p{L}*|dank|thx)(?!\p{L})/iu;

// Die Schreibverben aus `WRITING_ORDER_RE` (agenticLoop/routing.ts) ohne
// dessen Textsorten-Nomen: „Soll ich die vorletzte Pressemitteilung
// vorlesen?" ist ein Nachschlage-Angebot, kein Schreibauftrag.
const WRITING_VERB = /(?<!\p{L})(?:schreib|formulier|verfass|entwirf|entwerfe)\p{L}*/iu;

/**
 * Liest sich der Turn als Bearbeitung eines Artefakts, das der Thread hält?
 * Dieselben Muster wie Tier 2.7, das tiefer unten entscheidet. Der Anschluss
 * an einen Notebook-Turn steht dann zurück, sonst nähme er Tier 2.7 einen
 * Folgeauftrag weg („Und jetzt noch die Uhrzeit ergänzen" nach Notebook-Turn
 * UND Sharepic). Nach 2.7 verschieben geht nicht: `last_tool_context` bleibt
 * über Notebook-Turns stehen, und 2.7s MCP-Zweig nähme dann „nun die
 * vorletzte" für einen alten Konnektor.
 */
function editsThreadArtifact(state: ChatGraphState, text: string): boolean {
  const held = [state.lastToolContext, ...(state.threadArtifacts ?? [])];
  const kinds = new Set(held.map((a) => a?.kind));
  const addressed = (kind: 'document' | 'sheet') =>
    held.some((a) => a?.kind === kind && docFollowUpAddressed(state, kind, text, a));
  return (
    ((addressed('document') || addressed('sheet')) && DOC_MODIFY_PATTERN.test(text)) ||
    (kinds.has('image') &&
      (hasImageEditVerb(text) || isImageRegenRequest(text) || isImageEditInstruction(text))) ||
    (kinds.has('sharepic') && isSharepicEditInstruction(text))
  );
}

/**
 * Das Angebot, das eine nackte Bestätigung annimmt: die letzte Frage der
 * vorigen Antwort, sonst ihr letzter Satz. Die Frage zuerst, weil ein Füllsatz
 * dahinter („Sag mir einfach Bescheid!") das Angebot sonst verdeckt. `null`
 * ohne vorige Antwort im Verlauf.
 */
function previousAssistantOffer(messages: ChatGraphState['messages']): string | null {
  const lastUser = messages.map((m) => m.role).lastIndexOf('user');
  const previous = messages
    .slice(0, lastUser === -1 ? messages.length : lastUser)
    .filter((m) => m.role === 'assistant')
    .pop();
  if (!previous) return null;
  const sentences = extractMessageText(previous.content)
    .split(/(?<=[.?!])\s+/)
    .map((x) => x.trim())
    .filter(Boolean);
  return [...sentences].reverse().find((x) => x.endsWith('?')) ?? sentences.at(-1) ?? null;
}

// Woran eine längere Nachricht erkennbar am Werkzeugturn davor hängt. Ohne
// eines davon ist sie eine neue Frage, auch wenn sie kurz ist: „Wie ist die
// letzte Landtagswahl in Berlin ausgegangen?" pinnte live das Notebook des
// Turns davor (Beta 28.09.2026) — `isReferentialFollowup` lässt alles bis
// acht Wörter durch. Einwände gegen den Turn davor („stimmt nicht, du hast
// die Tools", „nochmal") hängen ebenfalls daran. Nicht „mehr" oder „Tools":
// zu allgemein, sie stehen auch in neuen Fragen (Review #3800).
const ANAPHORIC_CUE =
  /(?<![\p{L}])(?:davon|daraus|darin|dazu|dort|diese[rnms]?|dieselben?|n(?:ä|ae)chste[nrs]?|vorletzte[nrs]?|davor|danach|weitere[nrs]?|nochmal|noch\s+mal|erneut|stimmt\s+nicht)(?![\p{L}])/iu;
const SHORT_FOLLOWUP_WORDS = 4;

/**
 * Setzt dieser Turn nur die Werkzeugarbeit des vorigen fort? Kurz und
 * rückbezüglich (`isReferentialFollowup`: keine Höflichkeit, kein
 * Umschreiben, kein Erstellverb, ≤ 8 Wörter), kein Dank, und weder Artefakt
 * (`GENERATION_SIGNAL`) noch Schreibauftrag.
 *
 * Eine nackte Bestätigung („ja mach das") sagt selbst nichts — sie nimmt das
 * Angebot am Ende der vorigen Antwort an. Pin nur, wenn das kein Erstell- oder
 * Schreibangebot war („Soll ich daraus einen Social-Media-Post machen?" bleibt
 * beim heutigen Weg; „…, müsste ich diese neu nachschlagen." pinnt).
 */
function continuesToolTurn(text: string, messages: ChatGraphState['messages']): boolean {
  // „suche im web danach" nennt eine andere Quelle — kein Anschluss ans Notebook.
  if (EXPLICIT_WEB_SEARCH_PATTERN.test(text)) return false;
  if (BARE_CONFIRMATION.test(text)) {
    const offer = previousAssistantOffer(messages);
    return !(
      offer &&
      (CREATION_VERB_RE.test(offer) || GENERATION_SIGNAL.test(offer) || WRITING_VERB.test(offer))
    );
  }
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  return (
    isReferentialFollowup(text) &&
    (words <= SHORT_FOLLOWUP_WORDS || ANAPHORIC_CUE.test(text)) &&
    !THANKS.test(text) &&
    !GENERATION_SIGNAL.test(text) &&
    !looksLikeUnsourcedWritingOrder(text, { hasOwnMaterial: false })
  );
}

// Das „ja" auf das Angebot des Turns davor (#4367): die Art steht in
// `metadata.offer`, nicht im Text — der Turn wird genau das angebotene
// Artefakt, gebaut aus der vorigen Antwort. Vor dem Kurztext-Ausgang
// (< 10 Zeichen), der „ja gern" sonst als `direct` ohne Werkzeug beendet.
export function acceptOffer(facts: TurnFacts): TierDecision | null {
  const {
    state,
    startTime,
    messages,
    temporal,
    complexity,
    askText,
    hasCurrentBoard,
    hasCurrentDocument,
    hasDocMentions,
    hasAttachmentContext,
    hasImageAttachments,
  } = facts;
  if (
    state.lastTurnOffer &&
    !hasAttachmentContext &&
    !hasImageAttachments &&
    !hasDocMentions &&
    !hasCurrentDocument &&
    !hasCurrentBoard &&
    acceptsOffer(askText)
  ) {
    const kind = state.lastTurnOffer;
    const lastAssistantText = extractMessageText(
      messages.filter((m) => m.role === 'assistant').pop()?.content
    );
    log.info(`[Classifier] Accepts the offered ${kind} → create it from the previous answer`);
    recordDecision('classifier.tier', 'tier2_offer_accept', { inputs: { kind } });
    return {
      intent: artifactKind(kind).intent ?? 'produktion',
      acceptedOfferKind: kind,
      creationTopic: offerTopic(lastAssistantText) || null,
      searchSources: [],
      searchQuery: null,
      detectedFilters: null,
      reasoning: `Nimmt das Angebot an: ${artifactKind(kind).label}`,
      hasTemporal: temporal.hasTemporal,
      complexity,
      classificationTimeMs: Date.now() - startTime,
    };
  }

  return null;
}

// „ja" auf eine Rückfrage zu Tabelle, Präsentation oder Explainable des Threads —
// ein frei formuliertes Änderungsangebot oder die Löschrückfrage von
// confirmGate. Nur der Loop hat edit_sheet/edit_presentation; der
// Kurztext-Ausgang unten machte daraus `direct` ohne Werkzeug (#4456).
export function acceptArtifactQuestion(facts: TurnFacts): TierDecision | null {
  const { state, startTime, messages, temporal, complexity, askText, hasAttachmentContext } = facts;
  if (
    !hasAttachmentContext &&
    acceptsOffer(askText) &&
    // Die Werkzeug-Rückfrage zählt auch, wenn der Schreiber sie nicht als
    // Frage ausformuliert hat (live 11.10.2026: „ja" auf die Dokument-
    // Rückfrage landete bei `direct`).
    (state.lastTurnPendingConfirm === true ||
      /\?\s*$/.test(
        extractMessageText(messages.filter((m) => m.role === 'assistant').pop()?.content)
      )) &&
    (state.lastTurnPendingConfirm === true ||
      state.threadArtifacts?.some((a) =>
        (QUESTION_EDITABLE_KINDS as readonly string[]).includes(a.kind)
      ) === true)
  ) {
    recordDecision('classifier.tier', 'tier2_artifact_question_accept');
    return {
      intent: 'agentic',
      searchSources: [],
      searchQuery: null,
      detectedFilters: null,
      reasoning: 'Stimmt einer Rückfrage zu einer Tabelle/Präsentation zu → Werkzeug-Loop',
      artifactEditOrder: true,
      hasTemporal: temporal.hasTemporal,
      complexity,
      classificationTimeMs: Date.now() - startTime,
    };
  }

  return null;
}

// Dieselben Grenzen gelten für den Anschluss an einen GESCHEITERTEN
// Werkzeugturn weiter unten; darum stehen sie einmal hier.
function continuesPreviousToolTurn(facts: TurnFacts): boolean {
  const {
    state,
    messages,
    userContent,
    askText,
    hasBoards,
    hasCurrentDocument,
    hasDocMentions,
    hasAttachmentContext,
    hasImageAttachments,
  } = facts;
  return (
    (!!state.lastTurnNotebookId || state.lastTurnRetrievalFailed === true) &&
    state.agentConfig.identifier === 'gruenerator-universal' &&
    !hasAttachmentContext &&
    !hasImageAttachments &&
    !hasBoards &&
    !hasDocMentions &&
    !hasCurrentDocument &&
    continuesToolTurn(askText, messages) &&
    !editsThreadArtifact(state, userContent)
  );
}

// Der Turn davor hat mit `notebook_quellen` gearbeitet, und dieser knüpft
// nur daran an („nun die vorletzte", „die dritte davon", „ja dann mach
// das"). Ohne Pin fiel so ein Turn als vage Anschlussfrage auf
// `produktion` ohne Werkzeug (Beta 27.09.2026: „kein Werkzeug in diesem
// Turn"). Nicht für Erstellaufträge („mach daraus einen Post", „schreib
// eine PM dazu"), Höflichkeiten, Schreibaufträge an ein System-Notebook
// und nicht, wenn der Turn eigenes Material mitbringt.
export function continueNotebookTurn(facts: TurnFacts): TierDecision | null {
  const { state, startTime, userContent, temporal, complexity, askText } = facts;
  const lastTurnNotebookId = state.lastTurnNotebookId;
  if (
    continuesPreviousToolTurn(facts) &&
    lastTurnNotebookId &&
    (isUserNotebookId(lastTurnNotebookId) || !looksLikeNotebookWriteAsk(askText))
  ) {
    log.info('[Classifier] Follow-up on a notebook tool turn → loop with notebook_quellen pinned');
    recordDecision('classifier.tier', 'tier2_notebook_turn_followup', {});
    return {
      intent: 'agentic',
      mentionPinnedTool: 'notebook_quellen',
      searchSources: [],
      searchQuery: userContent.slice(0, 500),
      detectedFilters: null,
      reasoning: 'Anschluss an einen Notebook-Werkzeugturn → Werkzeug notebook_quellen',
      hasTemporal: temporal.hasTemporal,
      complexity,
      classificationTimeMs: Date.now() - startTime,
    };
  }

  return null;
}

// Anschluss an einen GESCHEITERTEN Werkzeugturn (#3778, beta 28.09.2026):
// `notebooks` scheiterte zweimal, dann fiel „finde es" auf `direct`
// (Einzeldurchlauf, kein Werkzeug) und „stimmt nicht du hast de tools" auf
// `produktion` (Loop, steps=0). Der Zweig darüber greift nur nach einem
// GELUNGENEN `notebook_quellen`-Aufruf; nach einem Fehlschlag gibt es
// nichts mitzuführen, die Anschlussfrage ist ein neuer Versuch. `agentic`
// öffnet den Loop, und der Planer sieht den Fehlschlag im Werkzeug-Replay.
// Für rückbezügliche Anschlüsse erzwingt der siebte Weg in
// `shouldForceFirstToolCall` den ersten Aufruf; eine nackte Bestätigung
// („ja dann mach das") ist dort nicht rückbezüglich und bleibt dem Planer
// überlassen. Kein Pin: welches Werkzeug diesmal richtig ist, steht in der
// Fehlermeldung (seit #3779 nennt `notebooks` für System-Notebooks
// `notebook_quellen`). Nicht für Fragen an die vorige Antwort („warum?"):
// die wollen eine Erklärung des Fehlschlags, keinen erzwungenen Neuversuch.
export function retryFailedToolTurn(facts: TurnFacts): TierDecision | null {
  const { state, startTime, userContent, temporal, complexity, askText } = facts;
  if (
    continuesPreviousToolTurn(facts) &&
    state.lastTurnRetrievalFailed &&
    !ANSWER_REPEAT_PATTERN.test(askText)
  ) {
    log.info('[Classifier] Follow-up on a failed tool turn → loop');
    recordDecision('classifier.tier', 'tier2_failed_tool_turn_followup', {});
    return {
      intent: 'agentic',
      searchSources: [],
      searchQuery: userContent.slice(0, 500),
      detectedFilters: null,
      reasoning: 'Anschluss an einen fehlgeschlagenen Werkzeugturn → Loop',
      hasTemporal: temporal.hasTemporal,
      complexity,
      classificationTimeMs: Date.now() - startTime,
    };
  }

  return null;
}
