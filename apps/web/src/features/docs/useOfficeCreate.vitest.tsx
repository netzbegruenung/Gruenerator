import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mutate = vi.fn<(vars: unknown, opts: { onSuccess: (b: { id: string }) => void }) => void>();
const navigate = vi.fn();

vi.mock('@gruenerator/docs', () => ({
  templates: [],
  useCreateDocument: () => ({ mutateAsync: vi.fn() }),
  useDocsAdapter: () => ({ navigateToDocument: vi.fn() }),
}));
vi.mock('@tanstack/react-query', () => ({ useQueryClient: () => ({}) }));
vi.mock('react-router-dom', () => ({ useNavigate: () => navigate }));
vi.mock('../../hooks/useBoardsTyped', () => ({
  useBoardsTyped: () => ({ createBoard: { mutate } }),
}));
vi.mock('../../stores/authStore', () => ({
  useAuthStore: (select: (s: { locale: string }) => unknown) => select({ locale: 'de-DE' }),
}));
vi.mock('./createSlideDeck', () => ({ createSlideDeck: vi.fn() }));

const { useOfficeCreate } = await import('./useOfficeCreate');

describe('useOfficeCreate.createBlankBoard', () => {
  beforeEach(() => mutate.mockClear());

  it('creates a kanban board by default', () => {
    const { result } = renderHook(() => useOfficeCreate());
    result.current.createBlankBoard();
    expect(mutate.mock.calls[0][0]).toEqual({ title: 'Neues Board', boardType: 'kanban' });
  });

  it('creates a whiteboard on request and opens it', () => {
    const { result } = renderHook(() => useOfficeCreate());
    result.current.createBlankBoard('whiteboard');
    expect(mutate.mock.calls[0][0]).toEqual({ title: 'Neues Whiteboard', boardType: 'whiteboard' });
    mutate.mock.calls[0][1].onSuccess({ id: 'b9' });
    expect(navigate).toHaveBeenCalledWith('/boards/b9');
  });
});
