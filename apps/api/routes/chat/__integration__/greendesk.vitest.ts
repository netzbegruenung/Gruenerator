/**
 * Greendesk through the real router: what the product does not serve is neither
 * built nor announced, and party words start no party search.
 */
import { describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  process.env.PRODUCT = 'greendesk';
  process.env.INSTANCE_ID = 'greendesk';
  process.env.PRIMARY_DOMAIN = 'desk.example';
});

vi.mock('../../../services/ai/execution/index.js', async () => {
  const { executeProviderStub } = await import('./harness/providerStub.js');
  return { executeProvider: executeProviderStub };
});

vi.mock('../services/artifactGeneration.js', async (orig) => {
  const { artifactGenerationStub } = await import('./harness/artifactGeneratorStub.js');
  return artifactGenerationStub((await orig()) as Record<string, unknown>);
});

vi.mock('../../../database/services/PostgresService.js', async () => {
  const { postgresMock } = await import('./harness/mocks.js');
  return postgresMock();
});
vi.mock('../services/threadPersistenceService.js', async () => {
  return await import('./harness/fakeThreadStore.js');
});
vi.mock('../services/threadAccessService.js', async () => {
  const { threadAccessMock } = await import('./harness/mocks.js');
  return threadAccessMock();
});
vi.mock('../services/compactionService.js', async (orig) => {
  const { compactionMock } = await import('./harness/mocks.js');
  return compactionMock((await orig()) as Record<string, unknown>);
});
vi.mock('../services/attachmentPersistenceService.js', async (orig) => {
  const { attachmentPersistenceMock } = await import('./harness/mocks.js');
  return attachmentPersistenceMock((await orig()) as Record<string, unknown>);
});
vi.mock('../services/pastChatRecallService.js', async (orig) => {
  const { pastChatRecallMock } = await import('./harness/mocks.js');
  return pastChatRecallMock((await orig()) as Record<string, unknown>);
});
vi.mock('../services/postResponseService.js', async (orig) => {
  const { postResponseMock } = await import('./harness/mocks.js');
  return postResponseMock((await orig()) as Record<string, unknown>);
});
vi.mock('../services/pipelineStateStore.js', async () => {
  const { pipelineStateStoreMock } = await import('./harness/mocks.js');
  return pipelineStateStoreMock();
});
vi.mock('../services/sharepicEditService.js', async (orig) => {
  const { sharepicEditMock } = await import('./harness/mocks.js');
  return sharepicEditMock((await orig()) as Record<string, unknown>);
});
vi.mock('../services/agenticLoop/agenticRespondService.js', async (orig) => {
  const { fakeStreamAgenticResponse } = await import('./harness/respondScript.js');
  return {
    ...((await orig()) as Record<string, unknown>),
    streamAgenticResponse: fakeStreamAgenticResponse,
  };
});
vi.mock('../services/responseStreamingService.js', async (orig) => {
  const { fakeResolveModel, fakeStreamForResolution, fakeStreamWithFallback } =
    await import('./harness/respondScript.js');
  return {
    ...((await orig()) as Record<string, unknown>),
    resolveModel: fakeResolveModel,
    streamForResolution: fakeStreamForResolution,
    streamWithFallback: fakeStreamWithFallback,
  };
});

const { useChatApp } = await import('./harness/suite.js');
const { userTurn } = await import('./harness/testApp.js');
const { runTurn } = await import('./harness/trace.js');
const { respond } = await import('./harness/respondScript.js');
const { detectSearchSources } =
  await import('../../../agents/langgraph/ChatGraph/nodes/classifierSignals.js');

const suite = useChatApp();

const turn = (text: string) =>
  runTurn(suite.baseUrl(), { messages: [userTurn(text)], agentId: 'gruenerator-universal' });

describe('Greendesk builds no sharepic', () => {
  it.each(['Erstelle ein Sharepic zum Sommerfest', '@sharepic Sommerfest'])('%s', async (text) => {
    const { events } = await turn(text);

    const loop = respond.agenticCalls[0];
    expect(loop?.finalState.compoundGenerationKind ?? null).toBeNull();
    expect(loop?.finalState.intent).not.toBe('sharepic');
    expect(events.map((e) => e.event).filter((name) => /sharepic|artifact/.test(name))).toEqual([]);
    const prompt = loop?.systemMessage ?? JSON.stringify(respond.singlePassCalls[0]?.messages);
    expect(prompt).toContain('Sharepics gibt es hier noch nicht');
  });
});

describe('party words start no party search', () => {
  it.each([
    'Was ist unsere Position zum Tarifvertrag?',
    'Fasse den Beschluss zusammen',
    'Wie schreibe ich einen Antrag auf Förderung?',
  ])('%s', async (text) => {
    await turn(text);

    const state = respond.agenticCalls[0]?.finalState;
    expect(state?.intent).not.toBe('search');
    expect(detectSearchSources(text, 'web')).not.toContain('documents');
  });
});
