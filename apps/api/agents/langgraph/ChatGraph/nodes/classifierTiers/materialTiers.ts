/**
 * Tier 2, first half: material the turn brings along (attached or picked
 * files, documents, notebook sources) and orders to edit an image.
 */

import { compoundGenerationKind } from '../../../../../routes/chat/services/agenticLoop/routing.js';
import { artifactKind } from '../../../../../routes/chat/services/artifactKindRegistry.js';
import { isWolkePhoto } from '../../../../../routes/chat/services/wolkePhoto.js';
import { type BranchOf, recordDecision } from '../../../../../utils/decisionJournal.js';
import { createLogger } from '../../../../../utils/logger.js';
import { hasImageEditVerb, mentionsImageNoun } from '../classifierHeuristics.js';
import { ARTIFACT_NOUN_BY_KIND, forbidsPersistentAction } from '../fastPathGuards.js';

import { classifyPickedMaterial } from './forcedSearch.js';

import type { ChatGraphState } from '../../types.js';
import type { TierDecision, TurnFacts } from './turnFacts.js';

const log = createLogger('ChatGraph:Classifier');

// Gemeinsam für Datei- und Bild-Anhang: ein Erstell-Auftrag über dem Anhang
// ist ein Erstell-Turn. `null` = kein Auftrag, der Aufrufer fällt weiter.
export function classifyCreationOrderOverAttachment(
  facts: TurnFacts,
  decision: BranchOf<'classifier.tier'>
): TierDecision | null {
  const { startTime, temporal, complexity, askText } = facts;
  const orderedKind = compoundGenerationKind('produktion', askText);
  const orderedIntent = orderedKind ? artifactKind(orderedKind).intent : null;
  if (!orderedKind || !orderedIntent) return null;
  log.info(`[Classifier] Creation order over an attachment → ${orderedIntent}`);
  recordDecision('classifier.tier', decision, { inputs: { kind: orderedKind } });
  return {
    intent: orderedIntent,
    searchSources: [],
    searchQuery: null,
    detectedFilters: null,
    reasoning: `Erstell-Auftrag über dem Anhang: ${artifactKind(orderedKind).label}`,
    hasTemporal: temporal.hasTemporal,
    complexity,
    classificationTimeMs: Date.now() - startTime,
  };
}

// Summary detection: when documents/attachments are present AND user asks for summary,
// force summary intent. Without documents, "fasse zusammen" goes to LLM for disambiguation
// (could mean web search + summarize, or conversation summary).
export function summarizeMaterial(facts: TurnFacts): TierDecision | null {
  const { startTime, userContent, hasAnyDocuments } = facts;
  const summaryPattern =
    /\b(fass[e]?\s+(das\s+|die\s+|den\s+)?(dokument\s+|datei\s+)?zusammen|zusammenfass|zusammenfassung|kurzfassung)\b/i;
  if (hasAnyDocuments && summaryPattern.test(userContent)) {
    const classificationTimeMs = Date.now() - startTime;
    log.info(`[Classifier] Summary request with documents detected, forcing summary intent`);
    return {
      intent: 'summary',
      searchSources: [],
      searchQuery: null,
      detectedFilters: null,
      reasoning: 'Summary request with documents attached',
      hasTemporal: false,
      complexity: 'simple' as const,
      classificationTimeMs,
    };
  }

  return null;
}

// Ein Erstell-Auftrag über gewähltem Material (Wolke, Connect, @Dokument,
// Dokument-Chat, Notebook-Quelle) ist ein Erstell-Turn — VOR den
// Zwangssuchen darunter. Die erzwingen `search`, weil der Einzeldurchlauf
// diese Arten nur über die Suche liest; `search` hat aber keine Erstell-Art,
// und „erstelle ein Sharepic mit diesem Bild" + Wolke-Foto kam live als
// „ich bin ein textbasiertes Modell" zurück (Prod 05.11.2026, `steps=0`).
// Wer das Material lesen kann, bekommt den Turn: Wolke-Fotos liest der
// Sharepic-Creator selbst (`photosForTurn`), also Einzeldurchlauf; alles
// andere liest nur die Schleife (`resolveTurnMaterial`), die die bestellte
// Art aus dem Auftrag ableitet und über `forceCompoundGeneration` zusichert.
// Eine Frage zum Material ohne Auftrag fällt weiter in die Zwangssuche.
export function createFromMaterial(facts: TurnFacts): TierDecision | null {
  const {
    state,
    startTime,
    userContent,
    temporal,
    complexity,
    askText,
    hasDocuments,
    hasDocumentChat,
    hasWolkeFiles,
    hasConnectFiles,
    hasNotebookSources,
  } = facts;
  const freshCloudFiles = !state.cloudFilesCarriedOnly && (hasWolkeFiles || hasConnectFiles);
  const freshNotebookSources = hasNotebookSources && !state.notebookSourcesCarriedOnly;
  if (
    (hasDocumentChat || hasDocuments || freshNotebookSources || freshCloudFiles) &&
    userContent.length > 0
  ) {
    const orderedKind = compoundGenerationKind('produktion', askText);
    if (orderedKind) {
      const onlyWolkePhotos =
        !hasDocumentChat &&
        !hasDocuments &&
        !freshNotebookSources &&
        !hasConnectFiles &&
        state.wolkeFiles.every(isWolkePhoto);
      if (orderedKind === 'sharepic' && onlyWolkePhotos) {
        const orderedTurn = classifyCreationOrderOverAttachment(
          facts,
          'tier2_cloud_photo_create_order'
        );
        if (orderedTurn) return orderedTurn;
      }
      log.info(`[Classifier] Creation order over picked material → loop (${orderedKind})`);
      recordDecision('classifier.tier', 'tier2_material_create_order', {
        inputs: { kind: orderedKind },
      });
      return {
        intent: 'agentic',
        searchSources: [],
        searchQuery: userContent.slice(0, 500),
        detectedFilters: null,
        reasoning: `Erstell-Auftrag über gewähltem Material: ${artifactKind(orderedKind).label} → Schleife`,
        hasTemporal: temporal.hasTemporal,
        complexity,
        classificationTimeMs: Date.now() - startTime,
      };
    }
  }

  return null;
}

// @dokumentchat multi-select: material for the loop (see the Wolke branch below).
export async function readChatDocuments(facts: TurnFacts): Promise<TierDecision | null> {
  const {
    startTime,
    userContent,
    conversationContext,
    topicalContext,
    temporal,
    complexity,
    documentChatToSearch,
    hasDocumentChat,
  } = facts;
  if (hasDocumentChat && userContent.length > 0) {
    return classifyPickedMaterial({
      reason: 'DocumentChat',
      docCount: documentChatToSearch.length,
      userContent,
      conversationContext,
      topicalContext,
      temporal,
      complexity,
      startTime,
    });
  }

  return null;
}

// Liegt im Thread ein früher hochgeladenes Foto (mit Bytes), hat ein
// Bearbeitungsauftrag ohne Anhang mehr als ein mögliches Ziel: das zuletzt
// erzeugte Bild und die Fotos. Der Einzeldurchlauf kennt nur das erzeugte —
// „mach aus meinem ursprünglichen Foto eine Sommer-Variante" bearbeitete das
// Winterbild, und ohne erzeugtes Bild kam „Bitte hänge ein Bild an" (#5879).
// Der Loop listet beide (`listTurnImageRefs`), und `edit_image` wählt per
// `bild`. Entschieden wird am Zustand, nicht am Wortlaut.
export function threadHasStoredPhoto(state: ChatGraphState): boolean {
  return (state.threadAttachments ?? []).some((a) => a.isImage && a.hasFileData);
}

export function editThreadPhotoInLoop(facts: TurnFacts, from: 'verb' | 'follow_up'): TierDecision {
  const { startTime, temporal, complexity } = facts;
  log.info(`[Classifier] Image edit with a stored thread photo → loop (${from})`);
  recordDecision('classifier.tier', 'tier2_image_edit_thread_photo_loop', {
    inputs: { from },
  });
  return {
    intent: 'agentic',
    searchSources: [],
    searchQuery: null,
    detectedFilters: null,
    reasoning: 'Bildbearbeitung mit gespeichertem Thread-Foto → Loop (edit_image wählt das Bild)',
    hasTemporal: temporal.hasTemporal,
    complexity,
    classificationTimeMs: Date.now() - startTime,
  };
}

// Image edit detection — generation intent, exclusive. Must beat the
// search-capable branches below so "bearbeite das Bild + @berlin" still
// routes to imageEditNode rather than RAG.
//
// Two trigger patterns:
//  1. Image attached + edit verb → image_edit (the natural-attach flow).
//  2. No attachment but verb + image noun ("bearbeite das Foto") →
//     image_edit anyway; the node returns the German "please attach an
//     image" error from imageEditNode.ts:64-72.
//
// Das Verbots-Gitter fehlte hier, obwohl Tier 2.7 es eine Stufe tiefer
// längst trägt: „Ändere das Bild nicht, sag mir nur was drauf ist" hat Verb
// UND Nomen und wurde deshalb zur Bearbeitung — die Verneinung stand
// dahinter und hat nie jemand gelesen. Dieselbe Bauform wie bei den anderen
// Artefaktarten, nur an der frühesten Stufe, wo sie am meisten kostet: was
// Tier 1 beansprucht, sieht keine spätere Prüfung mehr.
export function editImage(facts: TurnFacts): TierDecision | null {
  const { state, startTime, userContent, temporal, complexity, hasImageAttachments } = facts;
  const editVerb = userContent.length > 0 && hasImageEditVerb(userContent);
  if (
    editVerb &&
    (hasImageAttachments || mentionsImageNoun(userContent)) &&
    !forbidsPersistentAction(userContent, ARTIFACT_NOUN_BY_KIND.image)
  ) {
    // Nach einem Website-Turn ohne Bild ist das Foto oder das Design „Bild“ der Seite gemeint.
    // Der Bild-Knoten hätte nichts zu bearbeiten, und die Antwort meldete trotzdem Erfolg
    // (live 28.12.2026). Die Website-Werkzeuge hängen im Loop.
    if (
      !hasImageAttachments &&
      state.lastTurnEditables?.includes('site') === true &&
      !state.lastTurnEditables.includes('image')
    ) {
      log.info('[Classifier] Image wording after a site turn → loop');
      return {
        intent: 'agentic',
        searchSources: [],
        searchQuery: null,
        detectedFilters: null,
        reasoning: 'Bildwort nach einem Website-Turn → Loop (site_bearbeiten)',
        hasTemporal: temporal.hasTemporal,
        complexity,
        classificationTimeMs: Date.now() - startTime,
      };
    }
    if (!hasImageAttachments && threadHasStoredPhoto(state))
      return editThreadPhotoInLoop(facts, 'verb');
    log.info(
      `[Classifier] Image edit detected (attached=${hasImageAttachments}, noun=${mentionsImageNoun(userContent)}), forcing image_edit intent`
    );
    return {
      intent: 'image_edit',
      searchSources: [],
      searchQuery: null,
      detectedFilters: null,
      reasoning: hasImageAttachments
        ? 'Image attachment + edit verb → image_edit'
        : 'Edit verb + image noun without attachment → image_edit (node will ask for attachment)',
      hasTemporal: temporal.hasTemporal,
      complexity,
      classificationTimeMs: Date.now() - startTime,
    };
  }

  return null;
}

// Search-capable mentions take precedence over context-only branches.
// Co-present anchors (boards / doc-mentions / files / images) still inject
// into the system prompt via respondNode regardless of intent.

export async function readMentionedDocuments(facts: TurnFacts): Promise<TierDecision | null> {
  const {
    state,
    startTime,
    userContent,
    conversationContext,
    topicalContext,
    temporal,
    complexity,
    hasDocuments,
  } = facts;
  if (hasDocuments && userContent.length > 0) {
    return classifyPickedMaterial({
      reason: 'Document',
      docCount: state.documentIds.length,
      userContent,
      conversationContext,
      topicalContext,
      temporal,
      complexity,
      startTime,
    });
  }

  return null;
}

// Gewählte Wolke-/Connect-Dateien sind Material, kein Intent: die Schleife
// liest sie selbst (`resolveTurnMaterial`, Vorab-Abruf, `cloud_files`) und
// der Planer entscheidet, was der Turn will. Bis 06.11.2026 erzwangen sie
// `search`, und `search` montiert kein Erstell-Werkzeug — „erstelle ein bild
// von mir …", „nimm das bild im anhang für das sharepic" und „ja" bekamen
// live erfundene Ausreden statt eines Werkzeugs. Mitgeführte Dateien (#4112)
// beanspruchen den Turn gar nicht mehr: ihn entscheiden die Stufen darunter.
export async function readWolkeFiles(facts: TurnFacts): Promise<TierDecision | null> {
  const {
    state,
    startTime,
    userContent,
    conversationContext,
    topicalContext,
    temporal,
    complexity,
    hasWolkeFiles,
  } = facts;
  if (hasWolkeFiles && !state.cloudFilesCarriedOnly && userContent.length > 0) {
    return classifyPickedMaterial({
      reason: 'Wolke',
      hasText: !state.wolkeFiles.every(isWolkePhoto),
      docCount: state.wolkeFiles.length,
      userContent,
      conversationContext,
      topicalContext,
      temporal,
      complexity,
      startTime,
    });
  }

  return null;
}

export async function readConnectFiles(facts: TurnFacts): Promise<TierDecision | null> {
  const {
    state,
    startTime,
    userContent,
    conversationContext,
    topicalContext,
    temporal,
    complexity,
    hasConnectFiles,
  } = facts;
  if (hasConnectFiles && !state.cloudFilesCarriedOnly && userContent.length > 0) {
    return classifyPickedMaterial({
      reason: 'Connect',
      hasText: !state.connectFiles.every(isWolkePhoto),
      docCount: state.connectFiles.length,
      userContent,
      conversationContext,
      topicalContext,
      temporal,
      complexity,
      startTime,
    });
  }

  return null;
}

// Notebook documents handed over from the reader — same reason as @wolke:
// their content only reaches respondNode through the search path's fan-out.
// Only on the turn they were picked: carried from earlier turns they stay
// material (summary, loop seed, search fan-out) but must not claim every
// later turn — „Erstelle ein Sharepic …" after a pick would never build
// one, and small talk would run a search (#4861).
export async function readNotebookSources(facts: TurnFacts): Promise<TierDecision | null> {
  const {
    state,
    startTime,
    userContent,
    conversationContext,
    topicalContext,
    temporal,
    complexity,
    hasNotebookSources,
  } = facts;
  if (hasNotebookSources && !state.notebookSourcesCarriedOnly && userContent.length > 0) {
    return classifyPickedMaterial({
      reason: 'NotebookSource',
      docCount: state.notebookSources.length,
      userContent,
      conversationContext,
      topicalContext,
      temporal,
      complexity,
      startTime,
    });
  }

  return null;
}
