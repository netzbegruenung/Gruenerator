/**
 * A product without a party must not name one. Everything the model or the
 * person reads from us is assembled here and searched for party words; the
 * output of a failure is the work list.
 */
import { asSchema, type Tool } from 'ai';
import { describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  process.env.PRODUCT = 'greendesk';
  process.env.INSTANCE_ID = 'greendesk';
  process.env.PRIMARY_DOMAIN = 'desk.example';
});

vi.mock('../agents/AdminHiddenAgentsService.js', () => ({
  getHiddenAgentIdentifiersCached: async () => [],
}));
vi.mock('../user/textFormRepository.js', () => ({
  getTextFormForInjection: async () => null,
  getTextFormForInjectionById: async () => null,
}));

const { NEUTRAL_TEMPLATES } = await import('@gruenerator/shared/neutral-templates');
const { SKILLS, isSkillOfProduct } = await import('@gruenerator/shared/agents');
// By file URL: the API does not depend on the docs package, and its tsconfig
// takes no sources from outside apps/api.
const { templates } = (await import(
  new URL('../../../../packages/docs/src/lib/templates.ts', import.meta.url).href
)) as { templates: { id: string }[] };
const { buildSystemMessage } =
  await import('../../agents/langgraph/ChatGraph/nodes/respondNode.js');
const { buildDraftPromptGeneral, buildDraftPromptGrundsatz } =
  await import('../../agents/langgraph/prompts.js');
const { getAgent } = await import('../../routes/chat/agents/agentLoader.js');
const { buildChatToolCatalog } = await import('../../routes/chat/agents/toolCatalog.js');
const { assembleToolCatalog } =
  await import('../../routes/chat/services/agenticLoop/catalogAssembly.js');
const { LOOP_SUFFIX } = await import('../../routes/chat/services/agenticLoop/loopEngine.js');
const { createSourceRegistry } =
  await import('../../routes/chat/services/agenticLoop/sourceRegistry.js');
const { buildToolUsageBlock, buildTurnToolRules } =
  await import('../../routes/chat/services/agenticLoop/toolUsageBlock.js');
const { getInternalAgentPrompt, getInternalSkillPrompt } =
  await import('../skills/internalPrompts.js');
const { buildProductKnowledgeBlock } = await import('./productKnowledge.js');
const { buildGlossaryDefinitionsNote, buildGlossaryVocabularyNote } =
  await import('./productGlossary.js');
const { DOCUMENT_GENERATION_PROMPT } = await import('../docs/DocGenerationService.js');
const { SHEET_GENERATION_PROMPT } = await import('../sheets/SheetGenerationService.js');
const { PRESENTATION_GENERATION_PROMPT } =
  await import('../presentations/PresentationGenerationService.js');
const { buildStrictPrompt } = await import('../../routes/presentations/presentationAiService.js');
const { BOARD_GENERATION_PROMPT } = await import('../boards/BoardService.js');
const { CHAT_SYSTEM } = await import('../memory/memoryImport.js');
const { REVIEW_SYSTEM } = await import('../memory/memoryReview.js');
const { productVoice } = await import('./productVoice.js');
const { CURRENT_PRODUCT } = await import('../../config/product.js');

const PARTY =
  /gr(ü|ue)nerator|bündnis\s*90|\bdie grünen\b|\bgrüne[nrms]?\b|landesverb|sonnenblume|antragsgrün|wolke|gruenerator\.eu|grün-töne|#005538/i;

/** Matches that stay, each with its reason. An unused entry fails the test. */
const EXCEPTIONS: ReadonlyArray<{ text: string; reason: string }> = [];
const usedExceptions = new Set<string>();

/** Tool names and ids are on the wire, nobody reads them. */
function visible(text: string): string {
  let out = text
    .replace(/\bgruenerator[-_][a-z0-9_-]+/g, '')
    .replace(/@gruenerator\/[a-z-]+/g, '')
    .replace(/\b(add_wolke_folder|wolkeFolders?)\b/g, '');
  for (const exception of EXCEPTIONS) {
    if (!out.includes(exception.text)) continue;
    usedExceptions.add(exception.text);
    out = out.split(exception.text).join('');
  }
  return out;
}

/** The matching lines, so a failure says where to look. */
function partyLines(text: string): string[] {
  return visible(text)
    .split('\n')
    .filter((line) => PARTY.test(line))
    .map((line) => {
      const at = line.search(PARTY);
      return line.slice(Math.max(0, at - 80), at + 120);
    });
}

type Locale = 'de-DE' | 'de-AT';
type State = Parameters<typeof buildSystemMessage>[0];

async function makeState(locale: Locale, overrides: Record<string, unknown> = {}) {
  const agentConfig = await getAgent('gruenerator-universal');
  return {
    messages: [{ role: 'user', content: 'Hallo' }],
    threadId: 't-1',
    agentConfig,
    enabledTools: {},
    userLocale: locale,
    clientPlatform: 'web',
    visualBlocks: [],
    intent: 'direct',
    responseText: null,
    contentType: null,
    contextWindowTokens: 128000,

    attachmentContext: null,
    imageAttachments: [],
    threadAttachments: [],
    threadArtifacts: [],
    hasTabularAttachment: false,
    pdfFormAttachments: [],
    clientCanRunPython: true,

    notebookIds: [],
    notebookCollectionIds: [],
    notebookDocumentIds: [],
    defaultNotebookCollectionIds: [],
    defaultNotebookDocumentIds: [],
    documentIds: [],
    documentChatIds: [],
    docMentionIds: [],
    boardIds: [],
    sheetIds: [],
    sheetEditId: null,
    wolkeFiles: [],
    connectFiles: [],
    attachedWebpageUrls: [],

    boardContext: null,
    sheetContext: null,
    documentMentionContext: null,
    pipelineSourceText: null,
    currentDocument: null,
    currentCanvas: null,
    currentBoard: null,
    customSystemPrompt: null,
    roleBausteinActive: false,
    userRoles: [],
    activeRole: null,
    activeSkillMention: null,
    activeRecipeId: null,
    userInstructions: null,
    projectInstructions: null,
    projectDocs: null,
    memoryContext: null,
    chatHistoryContext: null,
    summaryContext: null,
    computedResult: null,
    computedResultFresh: false,
    isCompound: false,
    gatherSources: [],
    documentSources: [],
    perSourceResults: {},
    synthesisMode: null,
    searchResults: [],
    searchQuery: null,
    searchSources: [],
    searchErrors: [],
    sourcesCarriedFromThread: false,
    researchBrief: null,
    complexity: 'simple',
    citations: [],
    degradationNotes: [],
    imageEditDescriptions: null,
    mentionPinnedTool: null,
    injectionSuspected: false,
    forbiddenArtifactAction: null,
    generatedImage: null,
    imagePrompt: null,
    sharepicVariants: [],
    createdDocument: null,
    createdBoard: null,
    lastToolContext: null,
    ...overrides,
  } as unknown as State;
}

async function mountedTools(locale: Locale) {
  const state = await makeState(locale, {
    intent: 'agentic',
    cloudConnectionCount: 1,
    schedulePollsEntitled: true,
  });
  const assembled = await assembleToolCatalog(
    {
      state,
      sourceRegistry: createSourceRegistry(),
      sse: { send: () => undefined, isEnded: () => false } as never,
      threadId: 't-1',
    },
    {
      buildChatToolCatalog,
      loadMcpCatalog: async () => null as never,
      buildRecipeCatalog: async () =>
        SKILLS.filter((s) => isSkillOfProduct(s, 'greendesk')).map((s) => ({
          id: null,
          mention: s.mention,
          title: s.title,
          source: 'system' as const,
          recommendedTools: null,
        })) as never,
      resolveRecipe: async () => null,
      isForeignMcpServer: async () => false,
    }
  );
  return assembled.tools;
}

describe.each(['de-DE', 'de-AT'] as const)('%s is party-free', (locale) => {
  const messages = [
    'Schreib eine Einladung zum Sommerfest',
    'Was kannst du?',
    'Wie erstelle ich ein Dokument?',
    'Erstelle ein Sharepic zum Sommerfest',
  ];

  it('loop prompt', async () => {
    const tools = Object.keys(await mountedTools(locale));
    const usage = [false, true].map((banned) => buildToolUsageBlock(6, banned, tools));
    usage.push(
      buildTurnToolRules({
        toolNames: [...tools, 'edit_sharepic', 'edit_sheet', 'edit_presentation'],
        researchBanned: false,
        hasCarriedSources: true,
        notebook: { id: 'nb-1', name: 'Energie' },
        notebookChosen: true,
      })
    );
    usage.push(buildGlossaryVocabularyNote(), buildGlossaryDefinitionsNote('Was ist Panda?'));
    expect(partyLines([LOOP_SUFFIX, ...usage].join('\n'))).toEqual([]);
  });

  it.each(messages)('respond prompt: %s', async (content) => {
    for (const intent of ['direct', 'agentic', 'summary', 'save_as_doc']) {
      const state = await makeState(locale, {
        intent,
        messages: [{ role: 'user', content }],
        clientPlatform: 'app',
        forbiddenArtifactAction: intent === 'direct' ? 'document' : null,
      });
      expect(partyLines(await buildSystemMessage(state))).toEqual([]);
    }
  });

  it('notebook prompt', () => {
    const voice = productVoice(CURRENT_PRODUCT, locale);
    const prompts = [
      buildDraftPromptGrundsatz(voice.collectionFallback),
      buildDraftPromptGrundsatz(),
      buildDraftPromptGeneral('Ihre Dokumente'),
    ];
    expect(partyLines(JSON.stringify(prompts, null, 1))).toEqual([]);
  });

  it('artefact and memory prompts', () => {
    const prompts = [
      DOCUMENT_GENERATION_PROMPT,
      SHEET_GENERATION_PROMPT,
      PRESENTATION_GENERATION_PROMPT,
      buildStrictPrompt('neutral'),
      BOARD_GENERATION_PROMPT,
      CHAT_SYSTEM,
      REVIEW_SYSTEM,
    ];
    expect(partyLines(prompts.join('\n'))).toEqual([]);
    expect(buildStrictPrompt('neutral')).not.toContain('#316049');
  });

  it('product_knowledge', async () => {
    const block = await buildProductKnowledgeBlock({
      locale,
      userId: null,
      question: 'Welche MCP-Server kennst du?',
    });
    expect(partyLines(block)).toEqual([]);
  });

  it.each(CURRENT_PRODUCT.agentIds ?? [])('agent role %s', async (id) => {
    const agent = await getAgent(id);
    // Without a file in the content directory a generic role steps in.
    expect(getInternalAgentPrompt(id)).toBeTruthy();
    expect(agent?.systemRole).toBe(getInternalAgentPrompt(id));
    const { identifier: _identifier, ...shown } = agent ?? { identifier: '' };
    expect(partyLines(JSON.stringify(shown, null, 1))).toEqual([]);
  });

  it('the five recipes', () => {
    const recipes = SKILLS.filter((s) => isSkillOfProduct(s, 'greendesk'));
    expect(recipes).toHaveLength(5);
    for (const recipe of recipes) {
      const body = getInternalSkillPrompt(recipe.mention);
      expect(body).toBeTruthy();
      expect(partyLines(`${recipe.title}\n${recipe.description}\n${body}`)).toEqual([]);
    }
  });

  it('mounted tool descriptions', async () => {
    const found: string[] = [];
    const tools = await mountedTools(locale);
    expect(tools).toHaveProperty('cloud_files');
    expect(tools).toHaveProperty('terminumfrage_anlegen');
    expect(tools).toHaveProperty('terminumfragen_werkzeuge_laden');
    for (const [name, mounted] of Object.entries(tools)) {
      const { description, inputSchema } = mounted as Tool;
      const schema = await asSchema(inputSchema as never).jsonSchema;
      const text = `${description ?? ''}\n${JSON.stringify(schema, null, 1)}`;
      found.push(...partyLines(text).map((line) => `${name}: ${line}`));
    }
    expect(found).toEqual([]);
  });

  it('document templates', () => {
    const neutral = templates.map((t) => ({ ...t, ...NEUTRAL_TEMPLATES[t.id] }));
    expect(partyLines(JSON.stringify(neutral, null, 1))).toEqual([]);
  });
});

it('every exception is used', () => {
  expect(EXCEPTIONS.filter((e) => !usedExceptions.has(e.text))).toEqual([]);
});
