/**
 * Tier 2.7: follow-up on one of the thread's artifacts.
 *
 * chat_threads.last_tool_context is the only carrier a vague follow-up has
 * (mentions are stripped on send). Placed AFTER every explicit-anchor branch
 * (open editor surfaces, @-mentions, attachments) so it can never preempt
 * them; the deterministic tiers otherwise ignore lastToolContext and only the
 * Tier-4 LLM prose hint uses it. Belt-and-braces conditions below too.
 *
 * `tc` is the thread's NEWEST artifact unless the thread holds several and
 * the resolver picked an older one — see pickThreadArtifact.
 */

import {
  namesDocumentTarget,
  namesSheetTarget,
} from '../../../../../routes/chat/services/editAddressee.js';
import { orderMayMeanArtifact, orderText } from '../../../../../routes/chat/services/orderText.js';
import {
  isSharepicEditInstruction,
  namesSharepicTarget,
  sharepicEditAddressed,
} from '../../../../../routes/chat/services/sharepicEditHeuristics.js';
import { recordDecision } from '../../../../../utils/decisionJournal.js';
import { createLogger } from '../../../../../utils/logger.js';
import {
  DOC_MODIFY_PATTERN,
  hasImageEditVerb,
  isImageEditInstruction,
  isImageRegenRequest,
} from '../classifierHeuristics.js';
import {
  ARTIFACT_NOUN_BY_KIND,
  addressesThreadImage,
  asksForChatDeliverable,
  forbidsPersistentAction,
  namesNonImageArtifact,
  stripQuotedSpans,
} from '../fastPathGuards.js';

import { MCP_ACTION_PATTERN } from './agentTiers.js';
import { editThreadPhotoInLoop, threadHasStoredPhoto } from './materialTiers.js';

import type { ChatGraphState } from '../../types.js';
import type { TierDecision, TurnFacts } from './turnFacts.js';

const log = createLogger('ChatGraph:Classifier');

// A vague follow-up that CONTINUES the thread's last MCP connector task. The
// Tier-2.7 mcp branch re-scopes such a turn to that server (an @mention is
// stripped on send, so "denk dir was aus" / "versuchs nochmal" carry no textual
// trace). Anaphoric markers, OR bare "das"/"es" ONLY at a clause end (anaphora,
// e.g. "wo ist das?" — but NOT the article in "erkläre mir das Grundeinkommen").
const MCP_CONTINUATION_REFERENTIAL =
  /\b(dazu|davon|damit|daran|dahin|nochmal|noch\s?mal|nochmals|erneut|via\s+mcp|(?:ü|ue)ber\s+mcp|per\s+mcp)\b|\b(?:das|es)\b(?=\s*[?.!,]|\s*$)/iu;
// A NEW knowledge question / topic switch or a first-person comment — the shape
// of a message that ISN'T a connector-task instruction, so the imperative-
// continuation heuristic must NOT re-scope it to the last MCP server.
const NON_CONTINUATION_START =
  /^\s*(und\s+)?(was|wer|wie|warum|weshalb|wieso|wo|wann|welche\w*|wieviel\w*|wozu|wof(?:ü|ue)r|erkl(?:ä|ae)r\w*|ich|wir|mir|mich|mein\w*|unser\w*)\b/iu;
// Pure acknowledgement / greeting — not a task instruction either.
const MCP_CHITCHAT_ONLY =
  /^\s*(danke\w*|hallo|hi|hey|servus|moin|ok(?:ay)?|super|top|passt|cool|perfekt|nice|gut|prima|jo|ja|nein|n(?:ö|oe))\b[\s!.]*$/iu;
// Names of OUR OWN artifacts — a follow-up creating one of these is a different
// intent, not an MCP continuation, so it must NOT be hijacked to the connector.
const OWN_ARTIFACT_NOUN =
  /\b(sharepic|share-pic|bild|bilder|grafik|foto|pr(?:ä|ae)sentation|presentation|folien|slides?|tabelle|spreadsheet|kalkulation|dokument|board|reel|video|newsletter)\b/iu;

/** „Schreib das Dokument komplett neu" — der eine Fall, der den ganzen Text braucht. */
const FULL_REWRITE_ASK =
  /(?<!\p{L})(?:komplett|vollständig|ganz|grundlegend)\s+(?:neu|um|überarbeit)|neu\s+(?:schreiben|schreib|formulier|fassen|aufsetzen)|schreib\w*\s+(?:es|das|ihn|sie|den|die)\b[^.?!]{0,40}\bneu(?!\p{L})|von\s+grund\s+auf/iu;

/**
 * Hat eine Dokument- bzw. Tabellen-Bearbeitung in Tier 2.7 einen ADRESSATEN:
 * das Artefakt kam im Turn direkt davor (gebaut oder bearbeitet), oder der
 * Auftrag nennt es („das Dokument", „in der Tabelle", sein Titel)?
 *
 * `last_tool_context` überschreibt erst das nächste Artefakt, und
 * `DOC_MODIFY_PATTERN` feuert auf einzelne Verben — zehn Turns nach einem
 * Dokument wurde „Verbesser meine Formulierung: …" zu `modify_doc` (#3941).
 * Das offene Dokument fehlt hier absichtlich: mit `currentDocument` oder einem
 * Dokument-Chat entscheidet Tier 1 (`edit_current_doc`), und Tier 2.7 steht
 * dann ohnehin still.
 */
export function docFollowUpAddressed(
  state: ChatGraphState,
  kind: 'document' | 'sheet',
  text: string,
  target: { ref?: string | null; label?: string | null }
): boolean {
  // „Kam direkt davor" gilt nur für GENAU das Artefakt, auf das
  // `last_tool_context` zeigt — `lastTurnEditables` kennt nur die Art. Mit zwei
  // Dokumenten im Thread konnte die Modell-Wahl (`resolveEditTarget`) sonst das
  // ältere nehmen, und die Art des neueren stand dafür ein (Claude-Review #3949).
  // Eine Bearbeitung setzt `last_tool_context` nicht neu: nach der Bearbeitung
  // eines älteren Dokuments muss der nächste Auftrag es wieder nennen.
  if (
    state.lastTurnEditables?.includes(kind) === true &&
    target.ref != null &&
    target.ref === state.lastToolContext?.ref
  ) {
    return true;
  }
  const order = stripQuotedSpans(orderText(text));
  const title = target.label ?? null;
  return kind === 'document' ? namesDocumentTarget(order, title) : namesSheetTarget(order, title);
}

// "Kürze die Begründung auf die Hälfte" after a chat-created doc: the
// modify verbs match, but every doc branch above was gated on an anchor a
// chat-created doc doesn't have.
export async function editThreadDocument(facts: TurnFacts): Promise<TierDecision | null> {
  const {
    state,
    startTime,
    userContent,
    temporal,
    complexity,
    hasBoards,
    hasCurrentDocument,
    hasDocMentions,
    hasAnyDocuments,
  } = facts;
  const tc = await facts.threadArtifact();
  if (!tc || userContent.length === 0) return null;
  if (
    tc.kind === 'document' &&
    tc.ref &&
    !hasCurrentDocument &&
    !hasDocMentions &&
    !hasAnyDocuments &&
    !hasBoards &&
    DOC_MODIFY_PATTERN.test(userContent) &&
    // Und nur mit Adressat: `tc` ist Dauerzustand, das Verb allein kein
    // Auftrag an ein altes Dokument (#3941, siehe docFollowUpAddressed).
    docFollowUpAddressed(state, 'document', userContent, tc) &&
    // "Gib den Stand als JSON aus, keine Dokumentaktion" matches the modify
    // verbs and used to update the thread's last document anyway — this tier
    // is purely positive-patterned and had no negation check.
    !forbidsPersistentAction(userContent, ARTIFACT_NOUN_BY_KIND.document) &&
    // "Erstelle eine aktualisierte Zusammenfassung in zwei Stichpunkten"
    // orders a CHAT answer — the modify verb belongs to the summary, not
    // the artifact. Sticks only when the document itself is named.
    !asksForChatDeliverable(userContent, ARTIFACT_NOUN_BY_KIND.document)
  ) {
    // Gezielte Änderungen gehen an read_document/edit_document_text im
    // Loop — modify_doc schrieb für „kürz die Begründung" das ganze
    // Dokument neu in den Chat, samt Bestätigungskarte. Es bleibt der Weg
    // für ein ausdrückliches Neuschreiben.
    if (!FULL_REWRITE_ASK.test(userContent)) {
      recordDecision('classifier.tier', 'tier2.7_doc_targeted_edit');
      return {
        intent: 'agentic',
        docMentionIds: [tc.ref],
        searchSources: [],
        searchQuery: null,
        detectedFilters: null,
        reasoning: 'lastToolContext(document) + gezielte Änderung → edit_document_text im Loop',
        artifactEditOrder: true,
        hasTemporal: temporal.hasTemporal,
        complexity,
        classificationTimeMs: Date.now() - startTime,
      };
    }
    log.info('[Classifier] Follow-up doc rewrite via lastToolContext → modify_doc', {
      ref: tc.ref,
    });
    return {
      intent: 'modify_doc',
      docMentionIds: [tc.ref],
      searchSources: [],
      searchQuery: null,
      detectedFilters: null,
      reasoning: 'lastToolContext(document) + modification keywords → modify_doc on last doc',
      hasTemporal: temporal.hasTemporal,
      complexity,
      classificationTimeMs: Date.now() - startTime,
    };
  }

  return null;
}

// "Mach die erste Zeile fett" after a chat-created sheet: without this
// branch the follow-up fell through to GenerationScope, whose intent
// space is creation-only — it silently created a second, unrelated
// sheet instead of editing the one just made.
export async function editThreadSheet(facts: TurnFacts): Promise<TierDecision | null> {
  const {
    state,
    startTime,
    userContent,
    temporal,
    complexity,
    hasBoards,
    hasCurrentDocument,
    hasAnyDocuments,
    hasSheetMentions,
  } = facts;
  const tc = await facts.threadArtifact();
  if (!tc || userContent.length === 0) return null;
  if (
    tc.kind === 'sheet' &&
    tc.ref &&
    !hasCurrentDocument &&
    !hasSheetMentions &&
    // A spreadsheet file in the thread does not block: with a CSV AND a
    // chat-made sheet, an edit order goes to the editable sheet, not into
    // a new copy of the file (decision 08.11.2026). Calculation questions
    // carry no modify verb and stay with the file.
    (!hasAnyDocuments || state.hasTabularAttachment === true) &&
    !hasBoards &&
    DOC_MODIFY_PATTERN.test(userContent) &&
    docFollowUpAddressed(state, 'sheet', userContent, tc) &&
    !forbidsPersistentAction(userContent, ARTIFACT_NOUN_BY_KIND.sheet) &&
    // Same escape as the doc branch: a summary/bullet-point order without
    // the word "Tabelle" wants the answer in chat, not 7 sheet ops
    // (QA 08/2026: the two Stichpunkte never appeared).
    !asksForChatDeliverable(userContent, ARTIFACT_NOUN_BY_KIND.sheet)
  ) {
    log.info('[Classifier] Follow-up sheet edit via lastToolContext → edit_sheet', {
      ref: tc.ref,
    });
    return {
      intent: 'edit_sheet',
      sheetEditId: tc.ref,
      searchSources: [],
      searchQuery: null,
      detectedFilters: null,
      reasoning: 'lastToolContext(sheet) + modification keywords → edit_sheet on last sheet',
      hasTemporal: temporal.hasTemporal,
      complexity,
      classificationTimeMs: Date.now() - startTime,
    };
  }

  return null;
}

// "Nochmal, aber abends mit warmem Licht" after image generation — unlocks
// the router's last-image rehydration (gated on intent === 'image_edit').
//
// `isImageEditInstruction` ist der dritte Fall und war die Lücke: die
// vergleichende Anweisung mit benanntem Bildteil („Mach den Hintergrund
// dunkler"). Sie trägt weder ein Bearbeiten-Verb noch eine Neu-Formel, lag
// deshalb bis zur Löschung der LLM-Stufe bei dieser und fiel danach ins
// Residual — Prosa auf einen Auftrag, für den ein Bild bereitlag.
//
// Und nur mit Adressat — das Bild kam im Turn davor, oder der Auftrag nennt
// eins. `last_tool_context` bleibt „image", bis das nächste Artefakt kommt,
// und `isImageRegenRequest` feuert auf „nochmal"/„anders": Turns später
// wurde „Erklär das nochmal" zur Bildbearbeitung (Beta-Audit 30.09.2026).
//
// Ein Turn, der ein anderes Artefakt nennt, will das Bild DARIN, nicht ein
// anderes Bild: „nimm dieses bild und pack es in ein Sharepic" ging an
// FLUX zurück (live 06.11.2026), ebenso Dokument und Präsentation. Er
// fällt durch zum Weg dieses Artefakts, der das erzeugte Bild mitnimmt
// (`takesThreadImage`).
export async function editThreadImage(facts: TurnFacts): Promise<TierDecision | null> {
  const { state, startTime, userContent, temporal, complexity, hasImageAttachments } = facts;
  const tc = await facts.threadArtifact();
  if (!tc || userContent.length === 0) return null;
  if (
    tc.kind === 'image' &&
    !hasImageAttachments &&
    !namesNonImageArtifact(userContent) &&
    addressesThreadImage(userContent, state.lastTurnEditables?.includes('image') === true) &&
    (hasImageEditVerb(userContent) ||
      isImageRegenRequest(userContent) ||
      isImageEditInstruction(userContent)) &&
    !forbidsPersistentAction(userContent, ARTIFACT_NOUN_BY_KIND.image)
  ) {
    if (threadHasStoredPhoto(state)) return editThreadPhotoInLoop(facts, 'follow_up');
    log.info('[Classifier] Follow-up image edit via lastToolContext → image_edit');
    return {
      intent: 'image_edit',
      searchSources: [],
      searchQuery: null,
      detectedFilters: null,
      reasoning: 'lastToolContext(image) + edit/regenerate phrasing → image_edit',
      hasTemporal: temporal.hasTemporal,
      complexity,
      classificationTimeMs: Date.now() - startTime,
    };
  }

  return null;
}

// "Mach den Text größer" / "Anderer Hintergrund bitte" after a sharepic.
//
// This turn already had TWO corrections stacked on top of the LLM tier,
// which is the tell that the tier was never deciding anything: the LLM
// answers `image_edit` (its own reasoning names the *Sharepic*), the
// post-LLM patch below rewrites that to `sharepic`, and the router's
// refinement block then overrides the intent a third time and forces the
// tool regardless of what the classifier said. 27k characters, three
// corrections, one predetermined outcome.
//
// Narrow on ONE count now: with an image ATTACHED, image_edit is simply
// right. `isSharepicEditInstruction` is the STRICTER of the two edit
// heuristics (verb AND noun) — it is a subset of the router's
// `isSharepicRefinement`, so anything this branch forwards is something the
// refinement block accepts.
//
// The second exclusion is gone with the LLM tier: naming an image
// ("mach das Foto heller") used to step aside so the big prompt could pick
// image_edit. Without an attachment that verdict leads nowhere — the image
// node answers "bitte häng ein Bild an" — while the picture the user means
// is the sharepic's own background, which the sharepic edit path CAN change.
// The explicit phrasings still reach image_edit: Tier 1 above claims
// "bearbeite das Bild" (edit verb + image noun) before this branch runs.
// Wie die Edit-Weiche im Router (`earlyHandlerStage`): nur der Auftrag
// zählt, und mit mitgebrachtem Stoff nur, wenn er das Sharepic meint —
// sonst kürzt „kürzer bitte" unter einem Newsletter das Sharepic (#3918).
//
// `tc` stammt aus `last_tool_context`, und das überschreibt erst das
// nächste Artefakt — nach beliebig vielen Frage-Turns steht dort noch
// „sharepic". Deshalb derselbe Adressat wie im Router (Beta-Audit
// 30.09.2026); die offene Karte sieht nur der Router.
export async function editThreadSharepic(facts: TurnFacts): Promise<TierDecision | null> {
  const { state, startTime, userContent, temporal, complexity, hasImageAttachments } = facts;
  const tc = await facts.threadArtifact();
  if (!tc || userContent.length === 0) return null;
  if (
    tc.kind === 'sharepic' &&
    !hasImageAttachments &&
    isSharepicEditInstruction(orderText(userContent)) &&
    orderMayMeanArtifact(userContent, namesSharepicTarget) &&
    sharepicEditAddressed(orderText(userContent), {
      cardOpen: false,
      lastTurnSharepic: state.lastTurnEditables?.includes('sharepic') === true,
    })
  ) {
    log.info('[Classifier] Follow-up sharepic edit via thread artifact → sharepic');
    recordDecision('classifier.tier', 'tier2.7_sharepic_followup', {
      inputs: { artifactKind: tc.kind },
    });
    return {
      intent: 'sharepic',
      searchSources: [],
      searchQuery: null,
      detectedFilters: null,
      reasoning: 'threadArtifact(sharepic) + edit instruction → sharepic refinement',
      hasTemporal: temporal.hasTemporal,
      complexity,
      classificationTimeMs: Date.now() - startTime,
    };
  }

  return null;
}

// "denk dir ein muster aus" / "los, erstellen" / "wo ist das?" after an MCP
// turn: without this the vague follow-up went to the LLM which picked
// `direct` — the connector was never called (observed live). Re-scope to the
// last connector via tc.ref so the explicit-scope mount runs (retry-on-
// missing + note). Fires on an MCP-action verb, an
// anaphoric marker, OR a short IMPERATIVE continuation (a "do it" message
// that is NOT a new knowledge question, a first-person comment, or
// chitchat). Never hijacks a request to create one of our own artifacts.
export async function continueConnectorTask(facts: TurnFacts): Promise<TierDecision | null> {
  const { startTime, userContent, temporal, complexity } = facts;
  const tc = await facts.threadArtifact();
  if (!tc || userContent.length === 0) return null;
  const mcpWordCount = userContent.trim().split(/\s+/).filter(Boolean).length;
  const isImperativeContinuation =
    mcpWordCount <= 12 &&
    !NON_CONTINUATION_START.test(userContent) &&
    !MCP_CHITCHAT_ONLY.test(userContent);
  if (
    tc.kind === 'mcp' &&
    tc.ref &&
    !OWN_ARTIFACT_NOUN.test(userContent) &&
    (MCP_ACTION_PATTERN.test(userContent) ||
      MCP_CONTINUATION_REFERENTIAL.test(userContent) ||
      isImperativeContinuation)
  ) {
    log.info('[Classifier] Follow-up via lastToolContext(mcp) → agentic + scope', {
      scope: tc.ref,
    });
    recordDecision('classifier.tier', 'tier2.7_mcp_followup', {
      inputs: { mcpScope: tc.ref },
    });
    // `agentic` + Scope statt des stillgelegten `mcp` (#4043), wie oben.
    return {
      intent: 'agentic',
      mcpServerScope: tc.ref,
      searchSources: [],
      searchQuery: null,
      detectedFilters: null,
      reasoning: 'lastToolContext(mcp) + continuation phrasing → re-scope to last connector',
      hasTemporal: temporal.hasTemporal,
      complexity,
      classificationTimeMs: Date.now() - startTime,
    };
  }

  return null;
}
