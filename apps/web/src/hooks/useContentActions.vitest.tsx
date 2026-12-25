import { TRANSCRIPT_SECTION_CHARS } from '@gruenerator/contracts';
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const generateBoard = vi.hoisted(() => vi.fn());
const post = vi.hoisted(() => vi.fn());
const navigate = vi.hoisted(() => vi.fn());
const warning = vi.hoisted(() => vi.fn());

vi.mock('@gruenerator/shared/api', () => ({
  ApiError: Error,
  getContractsClient: () => ({ boards: { generateBoard } }),
}));
vi.mock('@gruenerator/ui', () => ({ toast: { warning, error: vi.fn() } }));
vi.mock('react-router-dom', () => ({ useNavigate: () => navigate }));
vi.mock('../components/utils/apiClient', () => ({ default: { post }, SERVER_TASK_TIMEOUT_MS: 1 }));
vi.mock('../components/utils/contentExtractor', () => ({ extractHTMLContent: vi.fn() }));

const { useContentActions } = await import('./useContentActions');

async function createBoard(content: string): Promise<string> {
  const { result } = renderHook(() =>
    useContentActions({ getContent: () => content, getTitle: () => 'Sitzung' })
  );
  await act(() => result.current.handleCreateBoard());
  return (generateBoard.mock.calls[0][0] as { body: { description: string } }).body.description;
}

describe('creating a board from a transcript', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    generateBoard.mockResolvedValue({ status: 201, body: { board: { id: 'b1' } } });
  });

  it('sends a short text as it is', async () => {
    expect(await createBoard('Ich rufe beim Bauamt an.')).toContain('Ich rufe beim Bauamt an.');
    expect(post).not.toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith('/boards/b1', expect.anything());
  });

  it('builds the board for a long text from its task list', async () => {
    post.mockResolvedValue({ data: { success: true, content: '<li>Bauamt anrufen</li>' } });
    const text = 'x'.repeat(TRANSCRIPT_SECTION_CHARS + 1);
    const description = await createBoard(text);
    expect(post).toHaveBeenCalledWith(
      '/voice/todo-list',
      { text, title: 'Sitzung' },
      expect.anything()
    );
    expect(description).toContain('Bauamt anrufen');
    expect(description).not.toContain('xxx');
    expect(warning).not.toHaveBeenCalled();
  });

  it('says so when the text was cut', async () => {
    const text = 'x'.repeat(TRANSCRIPT_SECTION_CHARS * 2);
    post.mockResolvedValue({
      data: { success: true, content: '', truncated: true, coveredChars: TRANSCRIPT_SECTION_CHARS },
    });
    await createBoard(text);
    expect(warning).toHaveBeenCalledExactlyOnceWith(
      'Nur die ersten 50 % des Textes wurden ausgewertet — das Board kann unvollständig sein.'
    );
  });
});
