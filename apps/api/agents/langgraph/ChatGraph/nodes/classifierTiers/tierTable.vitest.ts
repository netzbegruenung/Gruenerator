/**
 * The classifier's tiers, one by one and in order.
 *
 * What the whole classifier answers is covered next door
 * (`classifier*.vitest.ts`, the chat goldens). Here each tier is asked alone:
 * with a turn it must claim and with one it must pass on.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { type DocsTiebreakDecision } from '../docsIntentTiebreak.js';
import { type GenerationVerdict } from '../generationResolver.js';

import { type ClassifierTierId } from './tierTable.js';

import type { ChatGraphState } from '../../types.js';

const models = vi.hoisted(() => ({
  tiebreak: vi.fn(),
  editTarget: vi.fn(),
  refine: vi.fn(),
  generation: vi.fn(),
  connectors: vi.fn(),
}));

vi.mock('../docsIntentTiebreak.js', () => ({ classifyDocsIntentTiebreak: models.tiebreak }));
vi.mock('../editTargetResolver.js', () => ({ resolveEditTarget: models.editTarget }));
vi.mock('../queryRefineResolver.js', () => ({ refineSearchQuery: models.refine }));
vi.mock('../generationResolver.js', async (original) => ({
  ...(await original<typeof import('../generationResolver.js')>()),
  resolveGenerationScope: models.generation,
}));
vi.mock('../../../../../services/mcp/McpServerRegistry.js', () => ({
  McpServerRegistry: { getClassifierContext: models.connectors },
}));

const { buildTurnFacts } = await import('./turnFacts.js');
const { CLASSIFIER_TIERS } = await import('./tierTable.js');
const { decideResidual } = await import('./heuristicTiers.js');
type Turn = { text: string; state?: Record<string, unknown> };

const PHOTO = { name: 'foto.jpg', path: '/foto.jpg', mimeType: 'image/jpeg', shareLinkId: 's' };
const PDF = { name: 'text.pdf', path: '/text.pdf', mimeType: 'application/pdf', shareLinkId: 's' };
const OWN_NOTEBOOK = '7f1c1c1e-8a53-4a7e-9a71-0123456789ab';
const OPEN_DOC = { id: 'cur', title: 'Antrag', markdown: '# Antrag\n\nText' };
const DOC = { kind: 'document', ref: 'doc-1', label: 'Antrag Straßenbäume' };
const SHEET = { kind: 'sheet', ref: 'sheet-1', label: 'Mitglieder' };
const CONNECTOR = { kind: 'mcp', ref: 'srv-brevo', label: 'Brevo' };

const held = (artifact: { kind: string }) => ({
  lastToolContext: artifact,
  threadArtifacts: [artifact],
  lastTurnEditables: [artifact.kind],
});
const afterAnswer = (answer: string) => ({ previousAnswer: answer });
const agent = (fields: Record<string, unknown>) => ({ agentConfig: { title: 'T', ...fields } });

function factsFor({ text, state = {} }: Turn) {
  const { previousAnswer, ...fields } = state;
  const history = previousAnswer
    ? [
        { role: 'user', content: 'Was ist Tempo 30?' },
        { role: 'assistant', content: previousAnswer },
      ]
    : [];
  return buildTurnFacts(
    {
      messages: [...history, { role: 'user', content: text }],
      agentConfig: { identifier: 'gruenerator-universal', title: 'T' },
      enabledTools: {},
      userLocale: 'de-DE',
      attachmentContext: null,
      imageAttachments: [],
      threadAttachments: [],
      notebookIds: [],
      documentIds: [],
      documentChatIds: [],
      notebookSources: [],
      wolkeFiles: [],
      connectFiles: [],
      boardIds: [],
      sheetIds: [],
      docMentionIds: [],
      currentBoard: null,
      currentDocument: null,
      lastToolContext: null,
      threadArtifacts: [],
      ...fields,
    } as unknown as ChatGraphState,
    Date.now(),
    { picked: null }
  );
}

const tier = (id: ClassifierTierId) => CLASSIFIER_TIERS.find((t) => t.id === id)!;
const ask = async (id: ClassifierTierId, turn: Turn) => tier(id).decide(factsFor(turn));

/** Every tier that would claim this turn if it were asked first. */
async function claimants(turn: Turn): Promise<ClassifierTierId[]> {
  const ids: ClassifierTierId[] = [];
  for (const t of CLASSIFIER_TIERS) if (await t.decide(factsFor(turn))) ids.push(t.id);
  return ids;
}

const ORDER = [
  'tier1_edit_current_board',
  'tier1_modify_board',
  'tier1_edit_current_doc',
  'tier1_modify_doc',
  'tier2_agentura_create',
  'tier2_summary',
  'tier2_material_create_order',
  'tier2_document_chat',
  'tier2_image_edit',
  'tier2_documents',
  'tier2_wolke',
  'tier2_connect',
  'tier2_notebook_source',
  'tier2_selected_notebook',
  'tier2_thread_notebook_tool_ask',
  'tier2_offer_accept',
  'tier2_artifact_question_accept',
  'tier2_notebook_turn_followup',
  'tier2_failed_tool_turn_followup',
  'tier2_attachment',
  'tier2_image_attachment',
  'tier2_board_mention',
  'tier2_doc_mention',
  'tier2_examples_agent',
  'tier2_sharepic_agent',
  'tier2_bundestag_agent',
  'tier2_named_connector',
  'tier2_social_post',
  'tier2.7_document',
  'tier2.7_sheet',
  'tier2.7_image',
  'tier2.7_sharepic',
  'tier2.7_connector',
  'tier2.9_docs_help',
  'tier2.95_ambiguous_graphic',
  'tier2.97_existing_artifact_order',
  'tier3_short_message',
  'tier3_heuristic',
  'tier3.4_chat_recall',
  'tier3.4_recurring_order',
  'tier3.4_own_notebook',
  'tier3.5_loop_demotion',
  'tier3.8_generation_scope',
] as const;

const QUESTION = 'Was sagt ihr zum Ausbau der Windkraft?';

/** One claimed and one passed turn per tier. The passed one is as close as it gets. */
const CASES: Record<ClassifierTierId, { claims: Turn; decision: object; passes: Turn }> = {
  tier1_edit_current_board: {
    claims: { text: 'Verschiebe die Karte nach Erledigt', state: { currentBoard: { id: 'b' } } },
    decision: { intent: 'edit_current_board' },
    passes: {
      text: 'Verschiebe die Karte nach Erledigt',
      state: { currentBoard: { id: 'b' }, enabledTools: { edit_current_board: false } },
    },
  },
  tier1_modify_board: {
    claims: { text: 'Verschiebe die Karte nach Erledigt', state: { boardIds: ['b1'] } },
    decision: { intent: 'modify_board' },
    passes: { text: 'Wie viele Karten gibt es?', state: { boardIds: ['b1'] } },
  },
  tier1_edit_current_doc: {
    claims: { text: 'Kürze die Einleitung', state: { currentDocument: OPEN_DOC } },
    decision: { intent: 'edit_current_doc' },
    passes: { text: QUESTION, state: { currentDocument: OPEN_DOC } },
  },
  tier1_modify_doc: {
    claims: { text: 'Kürze die Einleitung', state: { docMentionIds: ['d1'] } },
    decision: { intent: 'modify_doc' },
    // The open document is not a mention of itself.
    passes: {
      text: 'Kürze die Einleitung',
      state: { docMentionIds: ['cur'], currentDocument: OPEN_DOC },
    },
  },
  tier2_agentura_create: {
    claims: { text: 'Erstell mir ein Rezept für Instagram-Posts' },
    decision: { intent: 'agentic', agenturaCreateOrder: true },
    passes: { text: 'Erstell mir einen Instagram-Post' },
  },
  tier2_summary: {
    claims: { text: 'Fasse das Dokument zusammen', state: { documentIds: ['d1'] } },
    decision: { intent: 'summary' },
    passes: { text: 'Fasse das Dokument zusammen' },
  },
  tier2_material_create_order: {
    claims: { text: 'Erstelle daraus eine Präsentation', state: { documentIds: ['d1'] } },
    decision: { intent: 'agentic', searchQuery: 'Erstelle daraus eine Präsentation' },
    passes: { text: QUESTION, state: { documentIds: ['d1'] } },
  },
  tier2_document_chat: {
    claims: { text: QUESTION, state: { documentChatIds: ['d1'] } },
    decision: { intent: 'agentic', readsPickedMaterial: true },
    passes: { text: QUESTION },
  },
  tier2_image_edit: {
    claims: { text: 'Bearbeite das Bild' },
    decision: { intent: 'image_edit' },
    passes: { text: 'Bearbeite das Bild nicht, sag mir nur was drauf ist' },
  },
  tier2_documents: {
    claims: { text: QUESTION, state: { documentIds: ['d1'] } },
    decision: { intent: 'agentic', readsPickedMaterial: true },
    passes: { text: QUESTION },
  },
  tier2_wolke: {
    claims: { text: QUESTION, state: { wolkeFiles: [PHOTO] } },
    decision: { intent: 'agentic', readsPickedMaterial: false },
    passes: { text: QUESTION, state: { wolkeFiles: [PHOTO], cloudFilesCarriedOnly: true } },
  },
  tier2_connect: {
    claims: { text: QUESTION, state: { connectFiles: [PDF] } },
    decision: { intent: 'agentic', readsPickedMaterial: true },
    passes: { text: QUESTION, state: { connectFiles: [PDF], cloudFilesCarriedOnly: true } },
  },
  tier2_notebook_source: {
    claims: { text: QUESTION, state: { notebookSources: [{ documentId: 'n' }] } },
    decision: { intent: 'agentic', readsPickedMaterial: true },
    passes: {
      text: QUESTION,
      state: { notebookSources: [{ documentId: 'n' }], notebookSourcesCarriedOnly: true },
    },
  },
  tier2_selected_notebook: {
    claims: { text: QUESTION, state: { notebookIds: [OWN_NOTEBOOK] } },
    decision: { intent: 'search', gatherSources: ['notebook-search'] },
    passes: { text: QUESTION },
  },
  tier2_thread_notebook_tool_ask: {
    claims: {
      text: 'Zeig mir fünf Stellen zum Klimaschutz',
      state: { threadNotebookId: OWN_NOTEBOOK },
    },
    decision: { intent: 'agentic', mentionPinnedTool: 'notebook_quellen' },
    passes: { text: 'Zeig mir fünf Stellen zum Klimaschutz' },
  },
  tier2_offer_accept: {
    claims: { text: 'ja gern', state: { lastTurnOffer: 'sharepic' } },
    decision: { intent: 'sharepic', acceptedOfferKind: 'sharepic' },
    passes: { text: 'ja gern' },
  },
  tier2_artifact_question_accept: {
    claims: {
      text: 'ja bitte',
      state: { threadArtifacts: [SHEET], ...afterAnswer('Soll ich die Zeile löschen?') },
    },
    decision: { intent: 'agentic', artifactEditOrder: true },
    passes: {
      text: 'ja bitte',
      state: { threadArtifacts: [SHEET], ...afterAnswer('Die Zeile ist gelöscht.') },
    },
  },
  tier2_notebook_turn_followup: {
    claims: { text: 'nun die vorletzte', state: { lastTurnNotebookId: OWN_NOTEBOOK } },
    decision: { intent: 'agentic', mentionPinnedTool: 'notebook_quellen' },
    passes: {
      text: 'Wie ist die letzte Landtagswahl ausgegangen?',
      state: { lastTurnNotebookId: OWN_NOTEBOOK },
    },
  },
  tier2_failed_tool_turn_followup: {
    claims: { text: 'finde es', state: { lastTurnRetrievalFailed: true } },
    decision: { intent: 'agentic', searchQuery: 'finde es' },
    passes: { text: 'finde es' },
  },
  tier2_attachment: {
    claims: { text: 'Übersetze das', state: { attachmentContext: 'Sehr geehrte …' } },
    decision: { intent: 'produktion' },
    passes: { text: 'Übersetze das' },
  },
  tier2_image_attachment: {
    claims: { text: 'Was ist das?', state: { imageAttachments: [{ name: 'a.jpg' }] } },
    decision: { intent: 'produktion' },
    passes: { text: 'Was ist das?' },
  },
  tier2_board_mention: {
    claims: { text: 'Wie viele Karten gibt es?', state: { boardIds: ['b1'] } },
    decision: { intent: 'produktion' },
    passes: { text: '', state: { boardIds: ['b1'] } },
  },
  tier2_doc_mention: {
    claims: { text: QUESTION, state: { docMentionIds: ['d1'] } },
    decision: { intent: 'produktion' },
    passes: { text: '', state: { docMentionIds: ['d1'] } },
  },
  tier2_examples_agent: {
    claims: {
      text: 'Tweet zur Verkehrswende',
      state: agent({
        identifier: 'gruenerator-ricarda-lang',
        enabledTools: ['examples'],
        alwaysSearchesExamples: true,
      }),
    },
    decision: { intent: 'examples', secondaryIntent: null },
    passes: { text: 'Tweet zur Verkehrswende' },
  },
  tier2_sharepic_agent: {
    claims: { text: 'zur Verkehrswende', state: agent({ identifier: 'gruenerator-sharepic' }) },
    decision: { intent: 'sharepic' },
    passes: {
      text: 'Was kannst du eigentlich?',
      state: agent({ identifier: 'gruenerator-sharepic' }),
    },
  },
  tier2_bundestag_agent: {
    claims: { text: 'zur Verkehrswende', state: agent({ identifier: 'gruenerator-bundestag' }) },
    decision: { intent: 'bundestag' },
    passes: {
      text: 'zur Verkehrswende',
      state: { ...agent({ identifier: 'gruenerator-bundestag' }), userLocale: 'de-AT' },
    },
  },
  tier2_named_connector: {
    claims: {
      text: 'Erstelle eine Brevo-Kampagne',
      state: agent({ identifier: 'gruenerator-universal', userId: 'u1' }),
    },
    decision: { intent: 'agentic', mcpServerScope: 'srv-brevo' },
    passes: {
      text: 'Ich finde Brevo super',
      state: agent({ identifier: 'gruenerator-universal', userId: 'u1' }),
    },
  },
  tier2_social_post: {
    claims: { text: 'Instagram-Post zu Tempo 30' },
    decision: { intent: 'produktion' },
    passes: { text: 'Sharepic für Instagram' },
  },
  'tier2.7_document': {
    claims: { text: 'Kürze die Begründung auf die Hälfte', state: held(DOC) },
    decision: { intent: 'agentic', docMentionIds: ['doc-1'], artifactEditOrder: true },
    // Ten turns later the verb alone is no order to the old document (#3941).
    passes: {
      text: 'Kürze die Begründung auf die Hälfte',
      state: { ...held(DOC), lastTurnEditables: [] },
    },
  },
  'tier2.7_sheet': {
    claims: { text: 'Ergänze in der Tabelle eine Spalte für Kosten', state: held(SHEET) },
    decision: { intent: 'edit_sheet', sheetEditId: 'sheet-1' },
    passes: { text: 'Ergänze in der Tabelle eine Spalte für Kosten', state: held(DOC) },
  },
  'tier2.7_image': {
    claims: { text: 'Mach den Hintergrund dunkler', state: held({ kind: 'image' }) },
    decision: { intent: 'image_edit' },
    passes: {
      text: 'Erklär das nochmal',
      state: { ...held({ kind: 'image' }), lastTurnEditables: [] },
    },
  },
  'tier2.7_sharepic': {
    claims: { text: 'Mach den Text größer', state: held({ kind: 'sharepic' }) },
    decision: { intent: 'sharepic' },
    passes: { text: QUESTION, state: held({ kind: 'sharepic' }) },
  },
  'tier2.7_connector': {
    claims: { text: 'denk dir was aus', state: held(CONNECTOR) },
    decision: { intent: 'agentic', mcpServerScope: 'srv-brevo' },
    passes: { text: 'Was ist das Grundeinkommen?', state: held(CONNECTOR) },
  },
  'tier2.9_docs_help': {
    claims: { text: 'Wie erstelle ich ein Sharepic?' },
    decision: { intent: 'hilfe' },
    passes: { text: 'Erstelle ein Sharepic' },
  },
  'tier2.95_ambiguous_graphic': {
    claims: { text: 'Erstelle eine Grafik zur Windkraft' },
    decision: { needsClarification: true, clarificationKind: 'graphic_kind' },
    passes: { text: 'Erstelle ein Sharepic zur Windkraft' },
  },
  'tier2.97_existing_artifact_order': {
    claims: { text: 'Da fehlt noch Gießen in der Tabelle', state: { threadArtifacts: [SHEET] } },
    decision: { intent: 'agentic', artifactEditOrder: true },
    passes: { text: 'Da fehlt noch Gießen in der Tabelle' },
  },
  tier3_short_message: {
    claims: { text: 'heller' },
    decision: { intent: 'agentic' },
    passes: { text: 'heller und freundlicher' },
  },
  tier3_heuristic: {
    claims: { text: 'Erstelle ein Sharepic zur Windkraft' },
    decision: { intent: 'sharepic' },
    passes: { text: 'Und wie sieht das in Bayern aus?' },
  },
  'tier3.4_chat_recall': {
    claims: { text: 'Was haben wir letzte Woche besprochen?' },
    decision: { intent: 'chat_history' },
    passes: { text: 'Was war meine allererste Frage in diesem Chat?' },
  },
  'tier3.4_recurring_order': {
    claims: {
      text: 'Erinnere mich jeden Montag an die Fraktionssitzung',
      state: { scheduledTasksEnabled: true },
    },
    decision: { intent: 'agentic', mentionPinnedTool: 'recurring_tasks' },
    passes: { text: 'Erinnere mich jeden Montag an die Fraktionssitzung' },
  },
  'tier3.4_own_notebook': {
    claims: { text: 'Was steht in meinem Notebook zur Kommunalwahl?' },
    decision: { intent: 'agentic', mentionPinnedTool: 'notebooks' },
    passes: { text: 'Was steht im Programm zur Kommunalwahl?' },
  },
  'tier3.5_loop_demotion': {
    claims: { text: 'Und wie sieht das in Bayern aus?' },
    decision: { intent: 'agentic' },
    passes: { text: 'Erstelle ein Sharepic zur Windkraft' },
  },
  'tier3.8_generation_scope': {
    claims: { text: 'Ich hätte gern ein Sharepic zur Windkraft' },
    decision: { intent: 'sharepic' },
    passes: { text: QUESTION },
  },
};

beforeEach(() => {
  models.tiebreak.mockReset().mockResolvedValue('question' satisfies DocsTiebreakDecision);
  models.editTarget.mockReset().mockResolvedValue(null);
  models.refine.mockReset().mockResolvedValue(null);
  models.generation
    .mockReset()
    .mockResolvedValue({ intent: 'sharepic' } satisfies GenerationVerdict);
  models.connectors.mockReset().mockResolvedValue([{ id: 'srv-brevo', name: 'Brevo' }]);
});

describe('tier order', () => {
  it('is the pinned one', () => {
    expect(CLASSIFIER_TIERS.map((t) => t.id)).toEqual(ORDER);
  });

  // Turns several tiers would take. The first one is the answer, so moving
  // either of them changes what the person gets.
  it.each<[string, Turn, ClassifierTierId, ClassifierTierId]>([
    [
      'a question about a feature is not an order for it',
      { text: 'Wie erstelle ich ein Sharepic?' },
      'tier2.9_docs_help',
      'tier3.8_generation_scope',
    ],
    [
      'an ambiguous "Grafik" is asked about before the rule table makes it an image',
      { text: 'Erstelle eine Grafik zur Windkraft' },
      'tier2.95_ambiguous_graphic',
      'tier3_heuristic',
    ],
    [
      'an edit order to a mentioned board is not mere context',
      { text: 'Verschiebe die Karte nach Erledigt', state: { boardIds: ['b1'] } },
      'tier1_modify_board',
      'tier2_board_mention',
    ],
    [
      'a creation order over picked material is not a question about it',
      { text: 'Erstelle daraus eine Präsentation', state: { documentIds: ['d1'] } },
      'tier2_material_create_order',
      'tier2_documents',
    ],
    [
      'accepting an offer is not small talk',
      { text: 'ja gern', state: { lastTurnOffer: 'sharepic' } },
      'tier2_offer_accept',
      'tier3_short_message',
    ],
  ])('%s', async (_, turn, first, later) => {
    const ids = await claimants(turn);
    expect(ids[0]).toBe(first);
    expect(ids).toContain(later);
  });
});

describe('each tier alone', () => {
  it('has a case here', () => {
    expect(Object.keys(CASES).sort()).toEqual([...ORDER].sort());
  });

  it.each(ORDER)('%s claims its turn and passes the next one on', async (id) => {
    const { claims, decision, passes } = CASES[id];
    expect(await ask(id, claims)).toMatchObject(decision);
    expect(await ask(id, passes)).toBeNull();
  });
});

describe('residual', () => {
  it('always answers', async () => {
    expect(await decideResidual(factsFor({ text: QUESTION }))).toMatchObject({ intent: 'agentic' });
  });

  it('hands the turn to the loop when the generation resolver gave no verdict', async () => {
    const text = 'Zeig die Zahlen als Diagramm und dann 8 Folien daraus';
    models.generation.mockResolvedValue(null);
    expect(await decideResidual(factsFor({ text }))).toMatchObject({ intent: 'agentic' });
    models.generation.mockResolvedValue('keine');
    expect(await decideResidual(factsFor({ text }))).not.toMatchObject({ intent: 'agentic' });
  });
});

describe('turn facts', () => {
  it('ask a model only when a tier needs the answer, and once', async () => {
    const facts = factsFor({
      text: 'Kürze die Begründung im Antrag',
      state: { ...held(DOC), threadArtifacts: [SHEET, DOC] },
    });
    expect(models.editTarget).not.toHaveBeenCalled();
    expect(models.generation).not.toHaveBeenCalled();
    await Promise.all([facts.threadArtifact(), facts.threadArtifact()]);
    expect(models.editTarget).toHaveBeenCalledTimes(1);

    const order = factsFor({ text: 'Ich hätte gern ein Sharepic zur Windkraft' });
    await order.generationScope();
    await order.generationScope();
    expect(models.generation).toHaveBeenCalledTimes(1);
  });
});
