import { beforeEach, describe, expect, it, vi } from 'vitest';

const readArtifactContent = vi.fn();
vi.mock('../chat/services/artifactReader.js', () => ({
  ARTIFACT_READ_KINDS: ['doc', 'board', 'sheet', 'presentation', 'pdf', 'canvas', 'file'],
  ArtifactNotReadableError: class ArtifactNotReadableError extends Error {},
  readArtifactContent: (...a: unknown[]) => readArtifactContent(...a),
}));

const { registerArtifactTools, MCP_ARTIFACT_MAX_CHARS } = await import('./artifactTools.js');

type Handler = (args: { kind: string; id: string }) => Promise<{
  content: Array<{ text: string }>;
  isError?: boolean;
}>;

function build(): Handler {
  const captured: { handler: Handler | null } = { handler: null };
  const server = {
    registerTool: (_n: string, _c: unknown, cb: unknown) => {
      captured.handler = cb as Handler;
    },
  };
  registerArtifactTools(server as never, { userId: 'user-1' });
  return captured.handler!;
}

beforeEach(() => vi.clearAllMocks());

describe('read_artifact (MCP)', () => {
  it('returns the content of an own artifact, read as the caller', async () => {
    readArtifactContent.mockResolvedValue('Hallo Welt');
    const res = await build()({ kind: 'doc', id: 'abc' });
    expect(res.content[0]!.text).toBe('Hallo Welt');
    expect(res.isError).toBeUndefined();
    expect(readArtifactContent).toHaveBeenCalledWith({ id: 'abc', kind: 'doc', userId: 'user-1' });
  });

  it('answers "nicht gefunden" for a foreign or trashed ref (reader yields null)', async () => {
    readArtifactContent.mockResolvedValue(null);
    const res = await build()({ kind: 'doc', id: 'fremd' });
    expect(res.isError).toBe(true);
    expect(res.content[0]!.text).toContain('nicht gefunden');
  });

  it('truncates very long content with a German note', async () => {
    readArtifactContent.mockResolvedValue('x'.repeat(MCP_ARTIFACT_MAX_CHARS + 50));
    const res = await build()({ kind: 'doc', id: 'abc' });
    expect(res.content[0]!.text).toContain('gekürzt');
    expect(res.content[0]!.text.length).toBeLessThan(MCP_ARTIFACT_MAX_CHARS + 200);
  });

  it('does not leak raw errors', async () => {
    readArtifactContent.mockRejectedValue(new Error('connection refused to 10.0.0.1'));
    const res = await build()({ kind: 'doc', id: 'abc' });
    expect(res.isError).toBe(true);
    expect(res.content[0]!.text).not.toContain('10.0.0.1');
  });
});
