import { beforeEach, describe, expect, it, vi } from 'vitest';

const aiObject = vi.hoisted(() => vi.fn());
vi.mock('../ai/generate.js', () => ({ aiObject: (c: unknown) => aiObject(c) }));

const { draftIssueFromThread, SupportIssueDraftError } = await import('./supportIssueDraft.js');

const person = { name: 'Anna Muster', username: 'amuster', email: 'anna@x.de' };
const thread = {
  threadId: '2f1c1b8e-8f5e-4a4e-9c0e-0a7d2c6f3b11',
  title: 'Export hängt',
  person,
  messages: [
    {
      role: 'user' as const,
      body: 'Hallo, ich bin Anna Muster. Der PDF-Export hängt bei 90 %.',
      pageContext: {
        url: 'https://gruenerator.eu/e/secret123?x=1',
        pathname: '/e/secret123',
        userAgent: 'Mozilla/5.0 Firefox/140',
        viewport: { width: 1280, height: 800 },
        appVersion: '2026.12.10',
      },
    },
    { role: 'admin' as const, body: 'Danke Anna, welches Dokument?', pageContext: null },
  ],
};

const draft = {
  kind: 'bug',
  title: 'PDF export hangs at 90 %',
  body: 'Reported by Anna Muster.',
  area: 'web',
  reason: null,
};

beforeEach(() => {
  aiObject.mockReset();
  aiObject.mockResolvedValue({ ok: true, data: draft });
});

function sentPrompt(): string {
  const call = aiObject.mock.calls[0]?.[0] as { prompt: string; system: string };
  return `${call.system}\n${call.prompt}`;
}

describe('draftIssueFromThread', () => {
  it('scrubs the thread before the model sees it', async () => {
    await draftIssueFromThread(thread);
    const prompt = sentPrompt();
    expect(prompt).not.toMatch(/Anna|Muster|anna@x\.de|secret123/);
    expect(prompt).toContain('/e/[redacted]');
  });

  it('passes the environment of each message', async () => {
    await draftIssueFromThread(thread);
    const prompt = sentPrompt();
    expect(prompt).toContain('2026.12.10');
    expect(prompt).toContain('Firefox/140');
    expect(prompt).toContain('1280x800');
  });

  it('uses the support_issue_draft lane at temperature 0', async () => {
    await draftIssueFromThread(thread);
    const call = aiObject.mock.calls[0]?.[0] as { lane: string; temperature: number };
    expect(call.lane).toBe('support_issue_draft');
    expect(call.temperature).toBe(0);
  });

  it('scrubs the model answer and appends the thread reference', async () => {
    const result = await draftIssueFromThread(thread);
    expect(result.body).not.toMatch(/Anna|Muster/);
    expect(result.body).toContain(`admin thread \`${thread.threadId}\``);
    expect(result.title).toBe('PDF export hangs at 90 %');
  });

  it('keeps a no_issue verdict with its reason', async () => {
    aiObject.mockResolvedValue({
      ok: true,
      data: {
        ...draft,
        kind: 'no_issue',
        reason: 'Usage question, Anna only asked how to log in.',
      },
    });
    const result = await draftIssueFromThread(thread);
    expect(result.kind).toBe('no_issue');
    expect(result.reason).toBe('Usage question, the user only asked how to log in.');
  });

  it('throws SupportIssueDraftError when the model fails', async () => {
    aiObject.mockResolvedValue({ ok: false, error: 'no tool call' });
    await expect(draftIssueFromThread(thread)).rejects.toBeInstanceOf(SupportIssueDraftError);
  });

  it('keeps the body within the create limit after the footer', async () => {
    aiObject.mockResolvedValue({ ok: true, data: { ...draft, body: 'x'.repeat(20000) } });
    const result = await draftIssueFromThread(thread);
    expect(result.body.length).toBeLessThanOrEqual(20000);
    expect(result.body).toContain('Reported via in-app support');
  });
});
