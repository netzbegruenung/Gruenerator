/**
 * The handler branches that can own the whole turn before the response stage.
 *
 * Order is the contract here, and every branch documents why it sits where it
 * does: social-post text edit → sharepic edit → sharepic refinement. Several of them share an
 * EDIT_NOUN_PATTERN, so moving one past another silently rehomes turns.
 *
 * Each branch either declines (falls through) or writes the whole SSE response
 * itself, which is what `handled: true` reports back to the router.
 */

import { parseSharepicChatProps } from '@gruenerator/contracts';

import { hasTermin } from '../../../services/sharepicCreator/briefFacts.js';
import { terminGapInstruction } from '../../../services/sharepicCreator/terminGap.js';
import { createLogger } from '../../../utils/logger.js';
import { appendTurnMaterial, setTurnMaterial } from '../services/materialItems.js';
import { orderMayMeanArtifact, orderText } from '../services/orderText.js';
import { berichtFuerKi } from '../services/sharepicBericht.js';
import {
  asksForNewArtifact,
  isSharepicModeEdit,
  looksLikeSharepicOrder,
  sharepicEditAddressed,
  swapsSharepicPhoto,
} from '../services/sharepicEditHeuristics.js';
import {
  handleSharepicEdit,
  isSharepicEditInstruction,
  namesSharepicTarget,
  threadHasSharepic,
} from '../services/sharepicEditService.js';
import { fillsSharepicGap, stateHasSharepic } from '../services/sharepicGap.js';
import { creatorRegionHint } from '../services/sharepicRegionHit.js';
import {
  getLastSharepicVariant,
  getSharepicVariantInWindow,
  isSharepicRefinement,
  type PriorSharepic,
} from '../services/sharepicVariantHelpers.js';
import {
  handleSocialPostTextEdit,
  isSocialTextEditInstruction,
  namesSocialPostTarget,
  socialPostEditAddressed,
} from '../services/socialPostEditService.js';
import { type SSEWriter } from '../services/sseHelpers.js';

import {
  type CleanupPending,
  type InitialState,
  type MaybeHandled,
  type StreamBody,
} from './types.js';

import type { ChatGraphState } from '../../../agents/langgraph/ChatGraph/types.js';
import type { StreamContext } from '../services/streamContext.js';
import type { Request } from 'express';

const log = createLogger('chatGraphContractRouter');

/**
 * A creator sharepic is revised by redrafting its spec, never by template ops.
 * A named card is revised as named — the open card follows its revisions, so an
 * older one was picked on purpose; a name outside the window is no creator
 * target, so a legacy card there still reaches `handleSharepicEdit`.
 */
export async function creatorRevisionTarget(
  threadId: string,
  variantId: string | null
): Promise<PriorSharepic | null> {
  const prior = variantId
    ? await getSharepicVariantInWindow(threadId, variantId)
    : await getLastSharepicVariant(threadId, null);
  return prior && parseSharepicChatProps(prior.props) ? prior : null;
}

/**
 * „Bereich markieren“: a creator revision never reaches handleSharepicEdit, so
 * the marked area has to ride in the instruction itself.
 */
function withMarkedRegion(
  instruction: string,
  prior: PriorSharepic,
  current: StreamBody['currentSharepic']
): string {
  const spec = current?.region ? parseSharepicChatProps(prior.props)?.creatorSpec : null;
  return spec && current?.region
    ? creatorRegionHint(instruction, spec, current.region)
    : instruction;
}

const SHAREPIC_CONTEXT_MAX = 4000;

/**
 * Sharepic-Modus: ein Turn, den keine
 * Bearbeitungstür nimmt („Passt die Farbe zu unserem CD?"), bekommt die Spec
 * der offenen Karte. Live 11.10.2026 riet das Modell sonst Farbe und Text aus
 * dem Verlauf — und behauptete Änderungen, die nie stattfanden.
 */
export async function buildSharepicContextBlock(
  threadId: string,
  variantId: string
): Promise<string | null> {
  const prior = await creatorRevisionTarget(threadId, variantId);
  const props = prior ? parseSharepicChatProps(prior.props) : null;
  if (!props) return null;
  const bericht = berichtFuerKi(props.bericht ?? []);
  return [
    'Aktives Sharepic (Sharepic-Modus) — Inhalt und Gestaltung der offenen Karte als Spec:',
    JSON.stringify(props.creatorSpec).slice(0, SHAREPIC_CONTEXT_MAX),
    ...(bericht ? [bericht] : []),
    'In diesem Turn wurde daran nichts geändert.',
  ].join('\n');
}

/** A follow-up edit right after a sharepic, seeded with the previous one. */
export interface SharepicRefinement {
  instruction: string;
  prior: PriorSharepic;
}

export interface EarlyHandlerStageParams {
  sse: SSEWriter;
  req: Request;
  classifiedState: ChatGraphState;
  initialState: InitialState;
  cleanupPending: CleanupPending;
  actualThreadId: string | undefined;
  userId: string;
  lastUserMessage: StreamContext['lastUserMessage'];
  lastUserTextNoMentions: string;
  imageAttachments: StreamContext['imageAttachments'];
  /** @bildbearbeiten — keeps every edit branch out of the way of a turn the
   *  user explicitly aimed at the image editor. */
  universalEditForced: boolean;
  rawCurrentSharepic: StreamBody['currentSharepic'];
  rawCurrentSocialPost: StreamBody['currentSocialPost'];
}

export interface EarlyHandlerStageOutput {
  /** Set when the refinement branch claimed the turn — it pins `sharepic` and
   *  hands the prior variant to the generator. */
  sharepicRefinement: SharepicRefinement | undefined;
  /** True when a branch pinned the intent (only the refinement does). */
  forcedTool: boolean;
}

export async function runEarlyHandlerStage({
  sse,
  req,
  classifiedState,
  initialState,
  cleanupPending,
  actualThreadId,
  userId,
  lastUserMessage,
  lastUserTextNoMentions,
  imageAttachments,
  universalEditForced,
  rawCurrentSharepic,
  rawCurrentSocialPost,
}: EarlyHandlerStageParams): Promise<MaybeHandled<EarlyHandlerStageOutput>> {
  let forcedTool = false;
  // Was der Turn direkt davor gebaut hat — der Adressat, den jede
  // Bearbeitungs-Weiche unten fragt (siehe `priorTurnEditables`).
  const lastTurnEditables = initialState.lastTurnEditables ?? [];
  const lastTurnSharepic = lastTurnEditables.includes('sharepic');
  // Hat der Auflöser unter mehreren Artefakten ein anderes als das Sharepic
  // gewählt, gehört der Auftrag nicht den Sharepic-Weichen: „Kürze den ersten
  // Absatz des Dokuments" nach einem Karussell wurde sonst ein neues Karussell
  // (#6215). Die Wahl des Modells ist das Signal, keine Wortliste.
  const resolvedTarget = classifiedState.resolvedEditTarget ?? null;
  const resolverPickedOther = resolvedTarget != null && resolvedTarget.kind !== 'sharepic';

  // === Social post TEXT edit (EXPERIMENTAL) ===
  // "Mach den Text knackiger" on a thread with a combined post edits the
  // PROSE, not the graphic. Must run BEFORE the sharepic edit branch: its
  // EDIT_NOUN_PATTERN contains `text`, so it would hijack these
  // instructions. Precedence: a plain Sharepic-Modus (rawCurrentSharepic
  // WITHOUT an activated post) wins — but when the user activated the
  // combined post (rawCurrentSocialPost, which may set both), text-ish
  // instructions edit the post and sharepic-noun instructions still fall
  // through to the sharepic path. Declines (returns false) when the
  // thread has no editable post.
  if (
    actualThreadId &&
    lastUserMessage &&
    imageAttachments.length === 0 &&
    classifiedState.intent !== 'image_edit' &&
    !universalEditForced &&
    (rawCurrentSocialPost != null || rawCurrentSharepic == null)
  ) {
    const editText = lastUserTextNoMentions.trim();
    const editOrder = orderText(editText);
    // Bringt die Nachricht Stoff mit, kann ein Auftrag ohne Ziel („übersetze
    // das", „kürzer bitte") den Stoff meinen statt des Posts — dann nur, wenn er
    // den Post nennt oder ihn ersetzt (#3918, `orderMayMeanArtifact`).
    //
    // Und nur mit Adressat (Karte, Post im Turn davor, oder der Auftrag nennt
    // ihn): `findSocialPost` findet sonst den Post von vor zehn Turns
    // (Beta-Audit 30.09.2026).
    if (
      editText &&
      isSocialTextEditInstruction(editOrder) &&
      orderMayMeanArtifact(editText, namesSocialPostTarget) &&
      socialPostEditAddressed(editOrder, {
        cardOpen: rawCurrentSocialPost != null,
        lastTurnPost: lastTurnEditables.includes('social_post'),
      })
    ) {
      // Sibling of the sharepic-branch log below: the two edit branches are
      // where a follow-up either lands correctly or is silently misread.
      log.info(
        `[ChatGraph] social post text-edit branch: ${JSON.stringify(editText.slice(0, 80))}`
      );
      const handled = await handleSocialPostTextEdit({
        sse,
        threadId: actualThreadId,
        userId,
        instruction: editText,
        postId: rawCurrentSocialPost?.postId ?? null,
        startTime: initialState.startTime,
        ...(classifiedState.classificationTimeMs != null && {
          classificationTimeMs: classifiedState.classificationTimeMs,
        }),
      });
      if (handled) {
        await cleanupPending(true);
        return { handled: true, result: { status: 200 as const, body: undefined } };
      }
    }
  }

  // === Sharepic edit: full NL editing of an existing chat sharepic ===
  // "Zeile 2 kürzer", "Balken nach oben", "anderes Hintergrundbild" on a
  // sharepic the thread already produced. Applies structured operations to
  // the (lazily minted) canvas document and updates the card in place —
  // see sharepicEditService. Falls through to the legacy text-regeneration
  // refinement below when no editable target exists.
  if (
    actualThreadId &&
    lastUserMessage &&
    imageAttachments.length === 0 &&
    classifiedState.intent !== 'image_edit' &&
    !universalEditForced &&
    !resolverPickedOther
  ) {
    const editText = lastUserTextNoMentions.replace(/@sharepic\b/gi, ' ').trim();
    const editOrder = orderText(editText);
    // Wie beim Post: mit eingefügtem Stoff nur, wenn der Auftrag das Sharepic
    // nennt oder ersetzt (#3918).
    const candidate =
      !editText || !orderMayMeanArtifact(editText, namesSharepicTarget)
        ? null
        : isSharepicEditInstruction(editOrder)
          ? 'edit-instruction'
          : isSharepicRefinement(editOrder)
            ? 'refinement'
            : rawCurrentSharepic != null && isSharepicModeEdit(editOrder)
              ? 'sharepic-mode'
              : null;
    // BOTH lanes must prove there is something to edit. `refinement` always
    // did; `edit-instruction` never did, and that asymmetry was a hole, not
    // a nuance: on a thread with no sharepic the handler declined, the turn
    // fell through, and the pipeline then CREATED a sharepic about the edit
    // instruction ("Mach den Text im Sharepic größer" became a sharepic
    // whose topic was that sentence). One check, both lanes.
    //
    // Existenz allein reicht nicht: der Auftrag braucht einen ADRESSATEN (offene
    // Karte, Sharepic im Turn davor, oder er nennt es) — sonst wird Tage später
    // „Mach mir eine Liste der Argumente" zur Sharepic-Bearbeitung. Gelesen
    // VOR dem Entfernen von „@sharepic": die Erwähnung nennt das Ziel.
    const sharepicTrigger =
      candidate &&
      sharepicEditAddressed(orderText(lastUserTextNoMentions), {
        cardOpen: rawCurrentSharepic != null,
        lastTurnSharepic,
      }) &&
      (rawCurrentSharepic != null || (await threadHasSharepic(actualThreadId)))
        ? candidate
        : null;
    if (sharepicTrigger) {
      // WHICH rule captured the turn, and on what text. This branch can end
      // a turn early (e.g. the "Welche Variante soll ich bearbeiten?"
      // clarification) without any other log line, so a message that was
      // never meant as a sharepic edit vanished into it leaving no trace —
      // a QA report of "my question was answered as an edit command" was
      // not diagnosable from the backend at all.
      log.info(
        `[ChatGraph] sharepic edit branch via ${sharepicTrigger}: ${JSON.stringify(editText.slice(0, 80))}`
      );
      const creatorPrior = await creatorRevisionTarget(
        actualThreadId,
        rawCurrentSharepic?.variantId ?? null
      );
      if (creatorPrior) {
        classifiedState.intent = 'sharepic';
        return {
          handled: false,
          sharepicRefinement: {
            instruction: withMarkedRegion(editText, creatorPrior, rawCurrentSharepic),
            prior: creatorPrior,
          },
          forcedTool: true,
        };
      }
      const handled = await handleSharepicEdit({
        sse,
        req,
        threadId: actualThreadId,
        userId,
        instruction: editText,
        currentSharepic: rawCurrentSharepic ?? null,
        startTime: initialState.startTime,
        ...(classifiedState.classificationTimeMs != null && {
          classificationTimeMs: classifiedState.classificationTimeMs,
        }),
      });
      if (handled) {
        await cleanupPending(true);
        return { handled: true, result: { status: 200 as const, body: undefined } };
      }
    }
  }

  // === Sharepic refinement: a follow-up edit right after a sharepic ===
  // "verlängern" / "kürzer" / "anderes Bild" after a sharepic means "adjust
  // the one you just made" — regenerate seeded with the previous sharepic's
  // text, not a fresh sharepic about the word "verlängern". Overrides whatever
  // intent the classifier picked (the edit verb alone rarely classifies as
  // sharepic). Skipped when an image is attached (that's image_edit territory),
  // except a photo swap onto the addressed sharepic (`photoSwap` below).
  // Creator sharepics already branch into this refinement from the edit branch
  // above; this block is reached when handleSharepicEdit declined: no target
  // variant, or a template with no descriptor (the narrow case).
  let sharepicRefinement: SharepicRefinement | undefined;
  // Ein Bild-Anhang mit Tauschauftrag („Nimm dieses Foto fürs Sharepic") an die
  // offene Karte oder das Sharepic im Turn davor ist KEINE Bildbearbeitung: die
  // Revision bekommt das Foto (photosForTurn). Eine bloße Bildänderung („Mach das
  // Bild heller") und `@bildbearbeiten` bleiben image_edit.
  const photoSwap =
    imageAttachments.length > 0 &&
    !universalEditForced &&
    (rawCurrentSharepic != null || lastTurnSharepic) &&
    swapsSharepicPhoto(orderText(lastUserTextNoMentions));
  if (
    actualThreadId &&
    lastUserMessage &&
    !universalEditForced &&
    !resolverPickedOther &&
    (photoSwap || (imageAttachments.length === 0 && classifiedState.intent !== 'image_edit'))
  ) {
    const followText = lastUserTextNoMentions;
    const followOrder = orderText(followText);
    if (
      photoSwap ||
      (isSharepicRefinement(followOrder) &&
        orderMayMeanArtifact(followText, namesSharepicTarget) &&
        // Derselbe Adressat wie oben: `getLastSharepicVariant` findet das Sharepic
        // noch 30 Nachrichten später, und „Ist das im Wahlprogramm anders?" wurde
        // so zur Neufassung des Sharepics (Beta-Audit 30.09.2026).
        sharepicEditAddressed(followOrder, {
          cardOpen: rawCurrentSharepic != null,
          lastTurnSharepic,
        }))
    ) {
      // The card the person has open is the one to revise, not the last one.
      const prior =
        (rawCurrentSharepic?.variantId
          ? await getSharepicVariantInWindow(actualThreadId, rawCurrentSharepic.variantId)
          : null) ?? (await getLastSharepicVariant(actualThreadId));
      if (prior) {
        sharepicRefinement = {
          instruction: withMarkedRegion(
            followText.replace(/@sharepic\b/gi, '').trim(),
            prior,
            rawCurrentSharepic
          ),
          prior,
        };
        classifiedState.intent = 'sharepic';
        // Ein überstimmtes image_edit darf nicht als Zweitauftrag nachlaufen.
        if (photoSwap && classifiedState.secondaryIntent === 'image_edit') {
          classifiedState.secondaryIntent = null;
        }
        forcedTool = true;
        log.info(
          `[ChatGraph] Sharepic refinement: "${sharepicRefinement.instruction}" on ${prior.canvasType}`
        );
      }
    } else if (
      // Adressat wie bei der Regel oben: offene Karte oder Sharepic im Turn davor
      // (`stateHasSharepic` allein nähme auch ein uraltes Artefakt). Frage und
      // neuer Schreibauftrag („Schreib mir einen Post für Do.") sind keine Antwort.
      (rawCurrentSharepic != null || lastTurnSharepic) &&
      !followText.includes('?') &&
      !asksForNewArtifact(followOrder) &&
      // Billigste Prüfung zuerst: der Lesezugriff nur bei einem Turn mit Tag.
      hasTermin(followOrder) &&
      stateHasSharepic(classifiedState)
    ) {
      // Die Antwort auf eine gemeldete Lücke („Do., 20.11., 18 Uhr, Kreisbüro"
      // nach „Termin ausgelassen") trägt weder Verb noch Nomen, also greift
      // keine Regel oben.
      const prior = await getLastSharepicVariant(actualThreadId);
      if (
        prior &&
        fillsSharepicGap(parseSharepicChatProps(prior.props)?.bericht ?? null, followOrder)
      ) {
        sharepicRefinement = { instruction: terminGapInstruction(followText), prior };
        classifiedState.intent = 'sharepic';
        forcedTool = true;
        log.info(`[ChatGraph] Sharepic gap filled: "${followText}"`);
      }
    }
  }

  // Ein Auftrag ans Sharepic („Prüf das Sharepic") gehört den Loop-Werkzeugen
  // (read/edit/check_sharepic). Mit der Spec als Material hielt der Router ihn
  // für einen Schreibauftrag mit Stoff und blieb im Single-Pass, ohne Werkzeuge.
  if (
    !sharepicRefinement &&
    rawCurrentSharepic != null &&
    actualThreadId &&
    !looksLikeSharepicOrder(orderText(lastUserTextNoMentions))
  ) {
    const sharepicContext = await buildSharepicContextBlock(
      actualThreadId,
      rawCurrentSharepic.variantId
    );
    if (sharepicContext) {
      appendTurnMaterial(classifiedState, { kind: 'sharepic', text: sharepicContext });
      setTurnMaterial(initialState, classifiedState.turnMaterial);
    }
  }
  return { handled: false, sharepicRefinement, forcedTool };
}
