import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => {
  class CanvasRenderUnavailableError extends Error {}
  class CanvasRenderFailedError extends Error {}
  return {
    sendEmail: vi.fn<(mail: Record<string, unknown>) => Promise<boolean>>(),
    isEmailConfigured: vi.fn(),
    isCanvasRenderConfigured: vi.fn(),
    renderCanvasDocument: vi.fn<(id: string, userId: string) => Promise<Buffer[] | null>>(),
    renderCreatorSharepic: vi.fn<(props: unknown, userId: string) => Promise<Buffer[]>>(),
    query: vi.fn(),
    CanvasRenderUnavailableError,
    CanvasRenderFailedError,
  };
});

vi.mock('../../services/email/index.js', () => ({
  sendEmail: m.sendEmail,
  isEmailConfigured: m.isEmailConfigured,
}));
vi.mock('../../services/canvasRender/canvasRenderService.js', () => ({
  isCanvasRenderConfigured: m.isCanvasRenderConfigured,
  renderCanvasDocument: m.renderCanvasDocument,
  renderCreatorSharepic: m.renderCreatorSharepic,
  CanvasRenderUnavailableError: m.CanvasRenderUnavailableError,
  CanvasRenderFailedError: m.CanvasRenderFailedError,
}));
vi.mock('../../database/services/PostgresService.js', () => ({
  getPostgresInstance: () => ({ query: m.query }),
}));

const CANVAS_ID = '5b0c7e7c-6d2f-4b8e-9a51-0c2f4f3b9d11';
// The session's address must never be the one mailed: the profile row decides.
const req = { user: { id: 'user-1', email: 'session@example.org' } } as never;

async function send(body: unknown) {
  const { sharepicMailContractRouter } = await import('./sharepicMailContractRouter.js');
  return sharepicMailContractRouter.send({ req, body } as never);
}

beforeEach(() => {
  m.sendEmail.mockReset().mockResolvedValue(true);
  m.isEmailConfigured.mockReset().mockReturnValue(true);
  m.isCanvasRenderConfigured.mockReset().mockReturnValue(true);
  m.renderCanvasDocument.mockReset().mockResolvedValue([Buffer.from('a'), Buffer.from('b')]);
  m.renderCreatorSharepic.mockReset().mockResolvedValue([Buffer.from('c')]);
  m.query.mockReset().mockResolvedValue([{ email: 'own@example.org', display_name: 'Anna' }]);
});

describe('sharepicMailContractRouter.send', () => {
  it('mails one PNG per page of a canvas to the profile address', async () => {
    const res = await send({ source: 'canvas', canvasId: CANVAS_ID });
    expect(res).toEqual({
      status: 200,
      body: { success: true, sentTo: 'own@example.org', images: 2 },
    });
    expect(m.renderCanvasDocument).toHaveBeenCalledWith(CANVAS_ID, 'user-1');
    expect(m.query.mock.calls[0]![1]).toEqual(['user-1']);
    const mail = m.sendEmail.mock.calls[0]![0] as {
      to: string;
      attachments: Array<{ filename: string; contentType: string }>;
    };
    expect(mail.to).toBe('own@example.org');
    expect(mail.attachments.map((a) => a.filename)).toEqual(['sharepic-1.png', 'sharepic-2.png']);
    expect(mail.attachments.every((a) => a.contentType === 'image/png')).toBe(true);
  });

  it('renders a chat sharepic without canvas from its props and escapes the label', async () => {
    const props = { creatorSpec: {}, attributions: [] };
    const res = await send({ source: 'creator', props, label: '<b>Klima</b>' });
    expect(res.status).toBe(200);
    expect(m.renderCreatorSharepic).toHaveBeenCalledWith(props, 'user-1');
    const mail = m.sendEmail.mock.calls[0]![0] as {
      html: string;
      attachments: Array<{ filename: string }>;
    };
    expect(mail.attachments.map((a) => a.filename)).toEqual(['sharepic.png']);
    expect(mail.html).toContain('&lt;b&gt;Klima&lt;/b&gt;');
    expect(mail.html).not.toContain('<b>Klima');
  });

  it('refuses without a stored address instead of using the session', async () => {
    m.query.mockResolvedValue([{ email: null, display_name: null }]);
    const res = await send({ source: 'canvas', canvasId: CANVAS_ID });
    expect(res.status).toBe(400);
    expect(m.sendEmail).not.toHaveBeenCalled();
  });

  it('answers 404 for a canvas the person cannot read', async () => {
    m.renderCanvasDocument.mockResolvedValue(null);
    expect((await send({ source: 'canvas', canvasId: CANVAS_ID })).status).toBe(404);
    expect(m.sendEmail).not.toHaveBeenCalled();
  });

  it('maps renderer errors: unavailable → 503, failed → 502', async () => {
    m.renderCanvasDocument.mockRejectedValueOnce(new m.CanvasRenderUnavailableError('busy'));
    expect((await send({ source: 'canvas', canvasId: CANVAS_ID })).status).toBe(503);
    m.renderCanvasDocument.mockRejectedValueOnce(new m.CanvasRenderFailedError('font'));
    expect((await send({ source: 'canvas', canvasId: CANVAS_ID })).status).toBe(502);
  });

  it('answers 413 when the pictures are too large for a mail', async () => {
    const { MAX_ATTACHMENT_BYTES } = await import('./sharepicMailContractRouter.js');
    m.renderCanvasDocument.mockResolvedValue([Buffer.alloc(MAX_ATTACHMENT_BYTES + 1)]);
    expect((await send({ source: 'canvas', canvasId: CANVAS_ID })).status).toBe(413);
    expect(m.sendEmail).not.toHaveBeenCalled();
  });

  it('answers 503 when mail or renderer is not configured, 502 when SMTP fails', async () => {
    m.isCanvasRenderConfigured.mockReturnValueOnce(false);
    expect((await send({ source: 'canvas', canvasId: CANVAS_ID })).status).toBe(503);
    m.sendEmail.mockResolvedValueOnce(false);
    expect((await send({ source: 'canvas', canvasId: CANVAS_ID })).status).toBe(502);
  });
});
