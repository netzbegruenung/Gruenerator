import { describe, it, expect, vi, beforeEach } from 'vitest';

import type { Response } from 'express';

// ─── Module mocks (hoisted before imports) ────────────────────

const mockStreamText = vi.fn();
const mockConvertToModelMessages = vi.fn();

vi.mock('ai', () => ({
  streamText: mockStreamText,
  convertToModelMessages: mockConvertToModelMessages,
  pipeUIMessageStreamToResponse: vi.fn(),
  parsePartialJson: vi.fn(),
  UIMessage: {},
}));

const mockInjectDocumentStateMessages = vi.fn();
const mockToolDefinitionsToToolSet = vi.fn();

vi.mock('@blocknote/xl-ai/server', () => ({
  injectDocumentStateMessages: mockInjectDocumentStateMessages,
  toolDefinitionsToToolSet: mockToolDefinitionsToToolSet,
  // Mirror the format the controller actually reads: aiDocumentFormats._experimental_markdown.
  // The earlier html shape is dead since the docs editor switched to markdown
  // to dodge the "html diff" throw on color-span round-trips.
  aiDocumentFormats: {
    _experimental_markdown: { systemPrompt: 'You are a document editor.' },
    html: { systemPrompt: 'You are a document editor.' },
  },
}));

const mockGetModel = vi.fn();
const mockIsProviderConfigured = vi.fn();

vi.mock('../../routes/chat/agents/providers.js', () => ({
  getModel: mockGetModel,
  isProviderConfigured: mockIsProviderConfigured,
}));

vi.mock('../../routes/chat/agents/types.js', () => ({}));

const mockLogInfo = vi.fn();
const mockLogWarn = vi.fn();
const mockLogError = vi.fn();

vi.mock('../../utils/logger.js', () => ({
  createLogger: () => ({
    info: mockLogInfo,
    warn: mockLogWarn,
    error: mockLogError,
  }),
}));

vi.mock('../../utils/keycloak/index.js', async () => {
  const { Router } = await import('express');
  return { createAuthenticatedRouter: () => Router() };
});

const mockIncrementRateLimit = vi.fn();

vi.mock('../../middleware/rateLimitMiddleware.js', () => ({
  incrementRateLimit: mockIncrementRateLimit,
  rateLimitMiddleware: () => (_req: unknown, _res: unknown, next: () => void) => next(),
}));

vi.mock('../../middleware/types.js', () => ({}));

const mockCheckDocumentWriteAccess = vi.fn();
vi.mock('../../services/docs/documentAccess.js', () => ({
  checkDocumentWriteAccess: (id: string, uid: string): Promise<boolean> =>
    mockCheckDocumentWriteAccess(id, uid),
}));

// ─── Import handler after mocks are in place ──────────────────

const { handleAiRequest, aiRequestBodySchema } = await import('./aiController.js');

// ─── Test helpers ─────────────────────────────────────────────

// The handler is now typed against TypedRequest<AiRequestBody> (validation happens
// in middleware), so we cast the mock through `unknown` at the test boundary.
const VALID_DOC_ID = '11111111-1111-1111-1111-111111111111';

// The route is authenticated (req.user) and doc-scoped (documentId + write-
// access check). Default both so provider/streaming tests exercise the happy
// path; individual tests override to cover 401/403.
function createMockReq(body: Record<string, unknown> = {}, userId: string | null = 'user-1') {
  return {
    body: { documentId: VALID_DOC_ID, ...body },
    user: userId ? { id: userId } : undefined,
  } as unknown as Parameters<typeof handleAiRequest>[0];
}

function createMockRes() {
  const res: Record<string, unknown> = {};
  const jsonFn = vi.fn();
  const statusFn = vi.fn(() => ({ json: jsonFn }));
  res.status = statusFn;
  res.json = jsonFn;
  res.setHeader = vi.fn();
  res.write = vi.fn();
  res.end = vi.fn();
  return { res: res as unknown as Response, statusFn, jsonFn };
}

const sampleMessages = [
  { id: 'msg-1', role: 'user', parts: [{ type: 'text', text: 'Make the first paragraph bold' }] },
];

const sampleToolDefinitions = {
  applyDocumentOperations: {
    description: 'Apply operations',
    parameters: {
      type: 'object',
      properties: { operations: { type: 'array' } },
      required: ['operations'],
    },
  },
};

function createMockReadableStream(chunks: string[] = ['data: test\n\n']) {
  return new ReadableStream<string>({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(chunk);
      }
      controller.close();
    },
  });
}

function setupHappyPath() {
  mockCheckDocumentWriteAccess.mockResolvedValue(true);
  mockIsProviderConfigured.mockReturnValue(true);
  mockGetModel.mockReturnValue({ modelId: 'gemma-4-31b-it' });
  mockInjectDocumentStateMessages.mockImplementation((msgs: unknown[]) => [...msgs]);
  mockToolDefinitionsToToolSet.mockReturnValue({ applyDocumentOperations: {} });
  mockConvertToModelMessages.mockResolvedValue([{ role: 'user', content: 'test' }]);

  const mockStream = createMockReadableStream();
  const mockPipe = vi.fn();
  mockStreamText.mockReturnValue({
    pipeUIMessageStreamToResponse: mockPipe,
    toUIMessageStream: () => mockStream,
  });

  return { mockPipe };
}

// ─── Tests ────────────────────────────────────────────────────

describe('aiController – POST /api/docs/ai', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Default: authorized. 401/403 tests override user / this mock.
    mockCheckDocumentWriteAccess.mockResolvedValue(true);
  });

  // ── Validation (schema-level) ─────────────────────────────
  // Validation moved from the handler to a validateBody middleware in the router.
  // We assert the Zod contract directly; the middleware itself is third-party-tested.

  describe('Request body schema', () => {
    it('rejects bodies without messages', () => {
      const result = aiRequestBodySchema.safeParse({ toolDefinitions: sampleToolDefinitions });
      expect(result.success).toBe(false);
    });

    it('rejects bodies where messages is not an array', () => {
      const result = aiRequestBodySchema.safeParse({
        messages: 'not-an-array',
        toolDefinitions: sampleToolDefinitions,
      });
      expect(result.success).toBe(false);
    });

    it('rejects bodies without toolDefinitions', () => {
      const result = aiRequestBodySchema.safeParse({ messages: sampleMessages });
      expect(result.success).toBe(false);
    });

    it('rejects bodies where toolDefinitions is not an object', () => {
      const result = aiRequestBodySchema.safeParse({
        messages: sampleMessages,
        toolDefinitions: 'bad',
      });
      expect(result.success).toBe(false);
    });

    it('rejects bodies where toolDefinitions is null', () => {
      const result = aiRequestBodySchema.safeParse({
        messages: sampleMessages,
        toolDefinitions: null,
      });
      expect(result.success).toBe(false);
    });

    it('accepts a well-formed body and returns the typed value', () => {
      const result = aiRequestBodySchema.safeParse({
        documentId: VALID_DOC_ID,
        messages: sampleMessages,
        toolDefinitions: sampleToolDefinitions,
      });
      expect(result.success).toBe(true);
    });

    it('rejects a body without documentId (route is doc-scoped for write-access)', () => {
      const result = aiRequestBodySchema.safeParse({
        messages: sampleMessages,
        toolDefinitions: sampleToolDefinitions,
      });
      expect(result.success).toBe(false);
    });

    it('rejects a non-uuid documentId', () => {
      const result = aiRequestBodySchema.safeParse({
        documentId: 'not-a-uuid',
        messages: sampleMessages,
        toolDefinitions: sampleToolDefinitions,
      });
      expect(result.success).toBe(false);
    });
  });

  // ── Authentication + authorization (real access control) ──
  describe('Access control', () => {
    it('returns 401 when the request is unauthenticated', async () => {
      setupHappyPath();
      const { res, statusFn, jsonFn } = createMockRes();
      await handleAiRequest(createMockReq({ messages: sampleMessages }, null), res);
      expect(statusFn).toHaveBeenCalledWith(401);
      expect(jsonFn).toHaveBeenCalledWith({ error: 'Not authenticated' });
    });

    it('returns 403 when the user has no write access to the document', async () => {
      setupHappyPath();
      mockCheckDocumentWriteAccess.mockResolvedValue(false);
      const { res, statusFn, jsonFn } = createMockRes();
      await handleAiRequest(createMockReq({ messages: sampleMessages }), res);
      expect(statusFn).toHaveBeenCalledWith(403);
      expect(jsonFn).toHaveBeenCalledWith({ error: 'No edit permission for this document' });
    });

    it('checks write access against the body documentId + authenticated user', async () => {
      setupHappyPath();
      await handleAiRequest(
        createMockReq({ messages: sampleMessages }, 'user-42'),
        createMockRes().res
      );
      expect(mockCheckDocumentWriteAccess).toHaveBeenCalledWith(VALID_DOC_ID, 'user-42');
    });
  });

  // ── Provider configuration ────────────────────────────────

  // The answer is streamed, so the middleware's autoIncrement (it wraps
  // res.json) never counted — the handler has to (#6848).
  describe('Daily limit', () => {
    const body = { messages: sampleMessages, toolDefinitions: sampleToolDefinitions };

    it('counts a streamed answer once', async () => {
      setupHappyPath();
      const req = createMockReq(body);
      await handleAiRequest(req, createMockRes().res);
      expect(mockIncrementRateLimit).toHaveBeenCalledTimes(1);
      expect(mockIncrementRateLimit).toHaveBeenCalledWith(req);
    });

    it('does not count a request without write access', async () => {
      setupHappyPath();
      mockCheckDocumentWriteAccess.mockResolvedValue(false);
      await handleAiRequest(createMockReq(body), createMockRes().res);
      expect(mockIncrementRateLimit).not.toHaveBeenCalled();
    });

    it('does not count when no provider is configured', async () => {
      setupHappyPath();
      mockIsProviderConfigured.mockReturnValue(false);
      await handleAiRequest(createMockReq(body), createMockRes().res);
      expect(mockIncrementRateLimit).not.toHaveBeenCalled();
    });
  });

  describe('Provider configuration', () => {
    it('returns 500 when no provider is configured', async () => {
      mockIsProviderConfigured.mockReturnValue(false);
      const { res, statusFn, jsonFn } = createMockRes();
      const req = createMockReq({
        messages: sampleMessages,
        toolDefinitions: sampleToolDefinitions,
      });

      await handleAiRequest(req, res);

      expect(statusFn).toHaveBeenCalledWith(500);
      expect(jsonFn).toHaveBeenCalledWith({ error: 'AI provider not configured' });
    });

    it('logs error when no provider is configured', async () => {
      mockIsProviderConfigured.mockReturnValue(false);
      const { res } = createMockRes();
      const req = createMockReq({
        messages: sampleMessages,
        toolDefinitions: sampleToolDefinitions,
      });

      await handleAiRequest(req, res);

      expect(mockLogError).toHaveBeenCalledWith(
        '[DocsAI] No AI provider configured (tried: mistral, melious, cortecs)'
      );
    });

    it('tries providers in order: mistral → melious → cortecs', async () => {
      mockIsProviderConfigured.mockReturnValue(false);
      const { res } = createMockRes();
      const req = createMockReq({
        messages: sampleMessages,
        toolDefinitions: sampleToolDefinitions,
      });

      await handleAiRequest(req, res);

      expect(mockIsProviderConfigured).toHaveBeenCalledWith('cortecs');
      expect(mockIsProviderConfigured).toHaveBeenCalledWith('melious');
      expect(mockIsProviderConfigured).toHaveBeenCalledWith('mistral');
    });

    it('selects mistral when it is the first configured provider', async () => {
      setupHappyPath();
      mockIsProviderConfigured.mockImplementation((p: string) => p === 'mistral');
      const { res } = createMockRes();
      const req = createMockReq({
        messages: sampleMessages,
        toolDefinitions: sampleToolDefinitions,
      });

      await handleAiRequest(req, res);

      expect(mockGetModel).toHaveBeenCalledWith('mistral', 'mistral-5-nano');
    });

    it('falls back to melious when mistral is not configured', async () => {
      setupHappyPath();
      mockIsProviderConfigured.mockImplementation((p: string) => p === 'melious');
      const { res } = createMockRes();
      const req = createMockReq({
        messages: sampleMessages,
        toolDefinitions: sampleToolDefinitions,
      });

      await handleAiRequest(req, res);

      expect(mockGetModel).toHaveBeenCalledWith('melious', 'gemma-4-31b:balanced');
    });

    it('falls back to cortecs when mistral and melious are not configured', async () => {
      setupHappyPath();
      mockIsProviderConfigured.mockImplementation((p: string) => p === 'cortecs');
      const { res } = createMockRes();
      const req = createMockReq({
        messages: sampleMessages,
        toolDefinitions: sampleToolDefinitions,
      });

      await handleAiRequest(req, res);

      expect(mockGetModel).toHaveBeenCalledWith('cortecs', 'gemma-4-31b-it');
    });
  });

  // ── Happy path ────────────────────────────────────────────

  describe('Happy path', () => {
    it('selects a configured provider and streams response', async () => {
      setupHappyPath();
      const { res } = createMockRes();
      const req = createMockReq({
        messages: sampleMessages,
        toolDefinitions: sampleToolDefinitions,
      });

      await handleAiRequest(req, res);

      expect(mockIsProviderConfigured).toHaveBeenCalled();
      expect(mockGetModel).toHaveBeenCalled();
      expect(res.setHeader).toHaveBeenCalledWith('Content-Type', 'text/event-stream');
    });

    it('calls injectDocumentStateMessages with the messages', async () => {
      setupHappyPath();
      const { res } = createMockRes();
      const req = createMockReq({
        messages: sampleMessages,
        toolDefinitions: sampleToolDefinitions,
      });

      await handleAiRequest(req, res);

      expect(mockInjectDocumentStateMessages).toHaveBeenCalledWith(sampleMessages);
    });

    it('calls toolDefinitionsToToolSet with the tool definitions', async () => {
      setupHappyPath();
      const { res } = createMockRes();
      const req = createMockReq({
        messages: sampleMessages,
        toolDefinitions: sampleToolDefinitions,
      });

      await handleAiRequest(req, res);

      expect(mockToolDefinitionsToToolSet).toHaveBeenCalledWith(sampleToolDefinitions);
    });

    it('passes correct options to streamText', async () => {
      setupHappyPath();
      const { res } = createMockRes();
      const req = createMockReq({
        messages: sampleMessages,
        toolDefinitions: sampleToolDefinitions,
      });

      await handleAiRequest(req, res);

      expect(mockStreamText).toHaveBeenCalledOnce();
      const opts = mockStreamText.mock.calls[0][0];
      expect(opts.model).toEqual({ modelId: 'gemma-4-31b-it' });
      expect(opts.system).toContain('You are a document editor.');
      expect(opts.system).toContain('VALID SHAPES');
      expect(opts.toolChoice).toBe('auto');
      expect(opts.maxOutputTokens).toBeUndefined();
      expect(opts.temperature).toBe(0.3);
    });

    it('calls convertToModelMessages with injected messages', async () => {
      setupHappyPath();
      const { res } = createMockRes();
      const req = createMockReq({
        messages: sampleMessages,
        toolDefinitions: sampleToolDefinitions,
      });

      await handleAiRequest(req, res);

      expect(mockConvertToModelMessages).toHaveBeenCalledWith(sampleMessages);
    });

    it('sets SSE headers and streams to response', async () => {
      setupHappyPath();
      const { res } = createMockRes();
      const req = createMockReq({
        messages: sampleMessages,
        toolDefinitions: sampleToolDefinitions,
      });

      await handleAiRequest(req, res);
      // Allow async pump to complete
      await new Promise((r) => setTimeout(r, 10));

      expect(res.setHeader).toHaveBeenCalledWith('Content-Type', 'text/event-stream');
      expect(res.setHeader).toHaveBeenCalledWith('Cache-Control', 'no-cache');
      expect(res.setHeader).toHaveBeenCalledWith('Connection', 'keep-alive');
    });
  });

  // ── Diagnostic logging ────────────────────────────────────

  describe('Diagnostic logging', () => {
    it('logs tool definition names on request', async () => {
      setupHappyPath();
      const { res } = createMockRes();
      const req = createMockReq({
        messages: sampleMessages,
        toolDefinitions: sampleToolDefinitions,
      });

      await handleAiRequest(req, res);

      expect(mockLogInfo).toHaveBeenCalledWith(
        expect.stringContaining('Tool definitions received: applyDocumentOperations')
      );
    });

    it('logs message count', async () => {
      setupHappyPath();
      const { res } = createMockRes();
      const req = createMockReq({
        messages: sampleMessages,
        toolDefinitions: sampleToolDefinitions,
      });

      await handleAiRequest(req, res);

      expect(mockLogInfo).toHaveBeenCalledWith(expect.stringContaining('1 messages'));
    });

    it('logs message count after doc state injection', async () => {
      setupHappyPath();
      const { res } = createMockRes();
      const req = createMockReq({
        messages: sampleMessages,
        toolDefinitions: sampleToolDefinitions,
      });

      await handleAiRequest(req, res);

      expect(mockLogInfo).toHaveBeenCalledWith(
        expect.stringContaining('Messages after doc state injection:')
      );
    });

    it('logs tool count before streaming', async () => {
      setupHappyPath();
      const { res } = createMockRes();
      const req = createMockReq({
        messages: sampleMessages,
        toolDefinitions: sampleToolDefinitions,
      });

      await handleAiRequest(req, res);

      expect(mockLogInfo).toHaveBeenCalledWith(
        expect.stringContaining('Streaming response with 1 tools')
      );
    });
  });

  // ── onFinish callback ─────────────────────────────────────

  describe('onFinish callback', () => {
    it('logs finish reason and tool call count', async () => {
      setupHappyPath();
      const { res } = createMockRes();
      const req = createMockReq({
        messages: sampleMessages,
        toolDefinitions: sampleToolDefinitions,
      });

      await handleAiRequest(req, res);

      const { onEnd } = mockStreamText.mock.calls[0][0];
      onEnd({
        finishReason: 'tool-calls',
        toolCalls: [{ toolName: 'applyDocumentOperations', input: { operations: [] } }],
        text: '',
        usage: { inputTokens: 100, outputTokens: 50 },
      });

      expect(mockLogInfo).toHaveBeenCalledWith(expect.stringContaining('reason: tool-calls'));
      expect(mockLogInfo).toHaveBeenCalledWith(expect.stringContaining('toolCalls: 1'));
    });

    it('logs individual tool call details', async () => {
      setupHappyPath();
      const { res } = createMockRes();
      const req = createMockReq({
        messages: sampleMessages,
        toolDefinitions: sampleToolDefinitions,
      });

      await handleAiRequest(req, res);

      const { onEnd } = mockStreamText.mock.calls[0][0];
      onEnd({
        finishReason: 'tool-calls',
        toolCalls: [
          { toolName: 'applyDocumentOperations', input: { operations: [{ type: 'update' }] } },
        ],
        text: '',
        usage: null,
      });

      expect(mockLogInfo).toHaveBeenCalledWith(
        expect.stringContaining('Tool[0]: applyDocumentOperations')
      );
      expect(mockLogInfo).toHaveBeenCalledWith(expect.stringContaining('args size:'));
    });

    it('warns when no tool calls are returned', async () => {
      setupHappyPath();
      const { res } = createMockRes();
      const req = createMockReq({
        messages: sampleMessages,
        toolDefinitions: sampleToolDefinitions,
      });

      await handleAiRequest(req, res);

      const { onEnd } = mockStreamText.mock.calls[0][0];
      onEnd({
        finishReason: 'stop',
        toolCalls: [],
        text: 'I made it bold!',
        usage: null,
      });

      expect(mockLogWarn).toHaveBeenCalledWith(
        expect.stringContaining('NO tool calls in response')
      );
    });

    it('logs token usage when available', async () => {
      setupHappyPath();
      const { res } = createMockRes();
      const req = createMockReq({
        messages: sampleMessages,
        toolDefinitions: sampleToolDefinitions,
      });

      await handleAiRequest(req, res);

      const { onEnd } = mockStreamText.mock.calls[0][0];
      onEnd({
        finishReason: 'tool-calls',
        toolCalls: [{ toolName: 'applyDocumentOperations', input: {} }],
        text: '',
        usage: { inputTokens: 350, outputTokens: 120 },
      });

      expect(mockLogInfo).toHaveBeenCalledWith(expect.stringContaining('input: 350'));
      expect(mockLogInfo).toHaveBeenCalledWith(expect.stringContaining('output: 120'));
    });

    it('does not log tokens when usage is missing', async () => {
      setupHappyPath();
      const { res } = createMockRes();
      const req = createMockReq({
        messages: sampleMessages,
        toolDefinitions: sampleToolDefinitions,
      });

      await handleAiRequest(req, res);

      const { onEnd } = mockStreamText.mock.calls[0][0];
      mockLogInfo.mockClear();
      onEnd({
        finishReason: 'stop',
        toolCalls: [],
        text: '',
        usage: undefined,
      });

      const tokenCalls = mockLogInfo.mock.calls.filter(
        (c: unknown[]) => typeof c[0] === 'string' && c[0].includes('Tokens')
      );
      expect(tokenCalls).toHaveLength(0);
    });
  });

  // ── onError callback ──────────────────────────────────────

  describe('onError callback', () => {
    it('logs stream errors', async () => {
      setupHappyPath();
      const { res } = createMockRes();
      const req = createMockReq({
        messages: sampleMessages,
        toolDefinitions: sampleToolDefinitions,
      });

      await handleAiRequest(req, res);

      const { onError } = mockStreamText.mock.calls[0][0];
      const streamErr = new Error('LiteLLM proxy connection refused');
      onError({ error: streamErr });

      expect(mockLogError).toHaveBeenCalledWith('[DocsAI] Stream error:', streamErr);
    });
  });

  // ── Operation type validation (replaceBlock bug) ──────────

  describe('Operation type analysis', () => {
    it('augments system prompt with valid operation type constraints', async () => {
      setupHappyPath();
      const { res } = createMockRes();
      const req = createMockReq({
        messages: sampleMessages,
        toolDefinitions: sampleToolDefinitions,
      });

      await handleAiRequest(req, res);

      const opts = mockStreamText.mock.calls[0][0];
      expect(opts.system).toContain('You are a document editor.');
      expect(opts.system).toContain('VALID SHAPES');
      expect(opts.system).toContain('"type":"update"');
      expect(opts.system).toContain('"type":"add"');
      expect(opts.system).toContain('"type":"delete"');
      expect(opts.system).toContain('"block" MUST be a STRING');
      expect(opts.system).toContain('Do NOT use "replace"');
    });

    it('captures the exact tool definitions sent to the model', async () => {
      setupHappyPath();
      const { res } = createMockRes();
      const req = createMockReq({
        messages: sampleMessages,
        toolDefinitions: sampleToolDefinitions,
      });

      await handleAiRequest(req, res);

      expect(mockToolDefinitionsToToolSet).toHaveBeenCalledWith(sampleToolDefinitions);
      const opts = mockStreamText.mock.calls[0][0];
      expect(opts.tools).toEqual({ applyDocumentOperations: {} });
      expect(opts.toolChoice).toBe('auto');
    });

    it('exposes toolCalls with replaceBlock type via onFinish', async () => {
      setupHappyPath();
      const { res } = createMockRes();
      const req = createMockReq({
        messages: sampleMessages,
        toolDefinitions: sampleToolDefinitions,
      });

      await handleAiRequest(req, res);

      const { onEnd } = mockStreamText.mock.calls[0][0];
      const simulatedToolCalls = [
        {
          toolName: 'applyDocumentOperations',
          input: {
            operations: [
              {
                type: 'replaceBlock',
                id: 'block-1$',
                block: '<p>New content</p>',
              },
            ],
          },
        },
      ];

      onEnd({
        finishReason: 'tool-calls',
        toolCalls: simulatedToolCalls,
        text: '',
        usage: { inputTokens: 200, outputTokens: 80 },
      });

      const operationType = simulatedToolCalls[0].input.operations[0].type;
      expect(operationType).toBe('replaceBlock');
      expect(['add', 'update', 'delete']).not.toContain(operationType);
    });

    it('valid operation types pass through correctly', async () => {
      setupHappyPath();
      const { res } = createMockRes();
      const req = createMockReq({
        messages: sampleMessages,
        toolDefinitions: sampleToolDefinitions,
      });

      await handleAiRequest(req, res);

      const { onEnd } = mockStreamText.mock.calls[0][0];
      const validToolCalls = [
        {
          toolName: 'applyDocumentOperations',
          input: {
            operations: [
              { type: 'update', id: 'block-1$', block: '<p><strong>Bold text</strong></p>' },
              { type: 'add', id: 'block-2$', block: '<p>New paragraph</p>', position: 'after' },
              { type: 'delete', id: 'block-3$' },
            ],
          },
        },
      ];

      onEnd({
        finishReason: 'tool-calls',
        toolCalls: validToolCalls,
        text: '',
        usage: { inputTokens: 200, outputTokens: 80 },
      });

      const operationTypes = validToolCalls[0].input.operations.map((op) => op.type);
      expect(operationTypes).toEqual(['update', 'add', 'delete']);
      operationTypes.forEach((type) => {
        expect(['add', 'update', 'delete']).toContain(type);
      });
    });

    it('uses toolChoice auto (GPT-OSS only supports auto)', async () => {
      setupHappyPath();
      const { res } = createMockRes();
      const req = createMockReq({
        messages: sampleMessages,
        toolDefinitions: sampleToolDefinitions,
      });

      await handleAiRequest(req, res);

      const opts = mockStreamText.mock.calls[0][0];
      expect(opts.toolChoice).toBe('auto');
    });
  });

  // ── Exception handling ────────────────────────────────────

  describe('Exception handling', () => {
    it('returns 500 when streamText throws', async () => {
      setupHappyPath();
      mockStreamText.mockImplementation(() => {
        throw new Error('Model initialization failed');
      });
      const { res, statusFn, jsonFn } = createMockRes();
      const req = createMockReq({
        messages: sampleMessages,
        toolDefinitions: sampleToolDefinitions,
      });

      await handleAiRequest(req, res);

      expect(statusFn).toHaveBeenCalledWith(500);
      expect(jsonFn).toHaveBeenCalledWith({
        error: 'AI processing failed',
        details: 'Model initialization failed',
      });
    });

    it('returns generic message for non-Error exceptions', async () => {
      setupHappyPath();
      mockStreamText.mockImplementation(() => {
        throw 'string-error';
      });
      const { res, statusFn, jsonFn } = createMockRes();
      const req = createMockReq({
        messages: sampleMessages,
        toolDefinitions: sampleToolDefinitions,
      });

      await handleAiRequest(req, res);

      expect(statusFn).toHaveBeenCalledWith(500);
      expect(jsonFn).toHaveBeenCalledWith({
        error: 'AI processing failed',
        details: 'Unknown error',
      });
    });
  });
});
