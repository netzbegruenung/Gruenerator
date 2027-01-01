/**
 * The output guards of a single-pass answer, in one place.
 *
 * Two paths stream one respond generation with no tool mounted: the fresh turn
 * (`responseSinglePass`) and the turn resumed after a pre-loop clarification
 * (`resumePipeline`). What can never be true in such a text is the same for
 * both, so both call this. The resumed turn used to persist its text unchecked.
 *
 * The agentic loop has its own equivalent in `agenticLoop/synthVerdicts.ts`,
 * which judges against the tool protocol of the run.
 */

import { dispositionOf, isGroundableProse } from '@gruenerator/shared/chat-intents';

import { knownArtifactRefs } from '../../../agents/langgraph/ChatGraph/nodes/artifactInventory.js';
import { createLogger } from '../../../utils/logger.js';

import { stripOutOfRangeCitations } from './agenticLoop/citationStrip.js';
import { editedArtifactKinds, guardedArtifactKinds } from './agenticLoop/editedArtifacts.js';
import {
  announcesPendingWork,
  stripFabricatedArtifactDelivery,
  stripFabricatedSystemClaims,
  stripPhantomArtifactCreation,
  stripPhantomArtifactEdit,
  stripPhantomMemoryClaim,
  stripPhantomToolFailure,
} from './outputSanity.js';

import type { ChatGraphState } from '../../../agents/langgraph/ChatGraph/types.js';

const log = createLogger('chatGraphContractRouter');

export interface SinglePassGuardInput {
  /** The streamed answer, already on the wire. */
  text: string;
  finalState: ChatGraphState;
  /** An artifact this turn produced outside `finalState`: sharepic variants or a generated image. */
  producedArtifact: boolean;
  /** Log prefix of the calling path, e.g. `[ChatGraph]`. */
  logPrefix: string;
}

export interface SinglePassGuardResult {
  text: string;
  /** True when a guard changed the text: the caller replaces the streamed deltas. */
  changed: boolean;
}

export function applySinglePassOutputGuards(input: SinglePassGuardInput): SinglePassGuardResult {
  const { finalState, producedArtifact, logPrefix } = input;
  let text = input.text;

  // The single-pass synth model cites numbers the registry can't back —
  // out-of-range ("[5]" with 3 sources) or, worst, [N] placeholders when
  // there are NO sources at all (observed on at-gruene-position). The
  // agentic loop already clamps; this is its single-pass equivalent.
  const sanity = stripFabricatedSystemClaims(text, [
    // The user's own message grounds a filename too — see the parameter
    // doc. Without it, "fass Internetkonzept.pdf zusammen" had its
    // answer deleted and replaced with a denial of file access.
    finalState.lastUserTextNoMentions ?? '',
    finalState.attachmentContext ?? '',
    finalState.currentDocument?.title ?? '',
    ...finalState.searchResults.map((r) => `${r.title ?? ''} ${r.content ?? ''}`),
  ]);
  if (sanity.fabricated.length > 0) {
    log.warn(
      `${logPrefix} Removed fabricated internal file claim(s): ${sanity.fabricated.join(', ')}`
    );
    text = sanity.text;
  }
  // A file the model typed out, or an artefact path it made up. This is
  // the path that produced the base64 „.pptx" and the 404'ing
  // /office/<uuid> on 02.08.2026 — single-pass, no artefact tool.
  const delivery = stripFabricatedArtifactDelivery(text, knownArtifactRefs(finalState));
  if (delivery.removed.length > 0) {
    log.warn(`${logPrefix} Removed fabricated artefact delivery: ${delivery.removed.join(', ')}`);
    text = delivery.text;
  }
  // Kein Werkzeug gemountet: „Ich habe mir das notiert" ist hier nie wahr (#3914).
  const phantomNote = stripPhantomMemoryClaim(text, { memoryRan: false, stepCount: 0 });
  if (phantomNote.removed.length > 0) {
    log.warn(
      `${logPrefix} Removed memory claim without memory step: ${phantomNote.removed.join(' | ')}`
    );
    text = phantomNote.text;
  }
  // Kein Werkzeug gemountet: „Ich habe die Tabelle sortiert" ist hier nie wahr
  // (#4458) — außer dem Bild, das `image`/`image_edit` vor der Antwort erzeugt hat.
  const phantomEdit = stripPhantomArtifactEdit(text, {
    edited: editedArtifactKinds([], finalState),
    guarded: guardedArtifactKinds(finalState),
  });
  if (phantomEdit.removed.length > 0) {
    log.warn(
      `${logPrefix} Removed artifact edit claim without a writing step: ${phantomEdit.removed.join(' | ')}`
    );
    text = phantomEdit.text;
  }
  // Ein Prosa-Turn (auch der Gruss) ruft kein Werkzeug: „der Aufruf ist
  // fehlgeschlagen" ist hier nie wahr. Nicht auf Erzeuger-Turns (Bild, Sharepic …)
  // — deren Fehlschlag ist echt.
  let phantomFailureRemoved = false;
  if (dispositionOf(finalState.intent ?? '') === 'prose') {
    const phantomFailure = stripPhantomToolFailure(text, { stepCount: 0 });
    phantomFailureRemoved = phantomFailure.removed.length > 0;
    if (phantomFailureRemoved) {
      log.warn(
        `${logPrefix} Removed tool failure claim without a tool step: ${phantomFailure.removed.join(' | ')}`
      );
      text = phantomFailure.text;
    }
  }
  // „Ich erstelle dir jetzt die Sharepics …" ohne Artefakt im Turn: nach dem
  // Turn läuft nichts mehr, die Erstellung findet nie statt (#4611).
  // Nur auf Prosa-Turns: ein Bearbeitungs- oder Erstell-Intent hat seinen
  // eigenen Ausgang, und eine Ankündigung kann dort wahr sein.
  const phantomCreation = stripPhantomArtifactCreation(text, {
    createdArtifact:
      !isGroundableProse(finalState.intent ?? '') ||
      producedArtifact ||
      finalState.createdDocument != null,
  });
  if (phantomCreation.removed.length > 0) {
    log.warn(
      `${logPrefix} Removed creation announcement without an artifact: ${phantomCreation.removed.join(' | ')}`
    );
    text = phantomCreation.text;
  }
  // Telemetry only — the text is already on the wire; the prompt rules are the fix.
  if (announcesPendingWork(text)) {
    log.warn(
      `${logPrefix} answer asks the user to wait for work that will not happen (intent=${finalState.intent ?? 'null'}): ${JSON.stringify(text.trim().slice(0, 100))}`
    );
  }
  const citeClamp = stripOutOfRangeCitations(text, finalState.citations.length);
  const changed =
    citeClamp.changed ||
    sanity.fabricated.length > 0 ||
    delivery.removed.length > 0 ||
    phantomNote.removed.length > 0 ||
    phantomEdit.removed.length > 0 ||
    phantomCreation.removed.length > 0 ||
    phantomFailureRemoved;

  return changed ? { text: citeClamp.text, changed: true } : { text: input.text, changed: false };
}
