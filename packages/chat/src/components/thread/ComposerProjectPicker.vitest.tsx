import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useAgentStore } from '../../stores/chatStore';

import { ComposerProjectPicker } from './ComposerProjectPicker';

const state = vi.hoisted(() => ({ isEmpty: true }));
vi.mock('@assistant-ui/react', () => ({
  useAuiState: (sel: (s: unknown) => unknown) =>
    sel({ optional: { thread: { isEmpty: state.isEmpty } } }),
}));
vi.mock('@gruenerator/shared/groups', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useUserGroups: () => ({
    data: [
      { id: 'g1', name: 'Wärmewende', last_activity_at: '2026-11-01T00:00:00Z' },
      { id: 'g2', name: 'Verkehr', last_activity_at: '2026-11-02T00:00:00Z' },
      { id: 'sys', name: 'Grünerator', is_system: true },
      { id: 'old', name: 'Wahlkampf 2025', archived_at: '2026-11-01T00:00:00Z' },
    ],
  }),
}));
vi.mock('@gruenerator/shared/api', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  fetchItemUsage: () =>
    Promise.resolve({ g1: { useCount: 3, lastUsedAt: '2026-12-01T00:00:00Z' } }),
}));

function renderPicker(props: Partial<React.ComponentProps<typeof ComposerProjectPicker>> = {}) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <ComposerProjectPicker {...props} />
    </QueryClientProvider>
  );
}

describe('ComposerProjectPicker', () => {
  beforeEach(() => {
    state.isEmpty = true;
    useAgentStore.setState({ pendingGroup: null });
  });

  it('puts used projects under „Zuletzt genutzt", hides system and archived ones, and stores the pick', async () => {
    const user = userEvent.setup();
    renderPicker();
    await user.click(screen.getByRole('button', { name: /Projekt für diesen Chat/ }));
    const menu = await screen.findByRole('menu', { name: 'Projekt' });
    await within(menu).findByText('Zuletzt genutzt');
    const names = within(menu)
      .getAllByRole('menuitemradio')
      .map((el) => el.textContent);
    expect(names).toEqual(['Kein Projekt', 'Wärmewende', 'Verkehr']);
    expect(within(menu).queryByText('Grünerator')).not.toBeInTheDocument();
    expect(within(menu).queryByText('Wahlkampf 2025')).not.toBeInTheDocument();
    await user.click(within(menu).getByText('Verkehr'));
    expect(useAgentStore.getState().pendingGroup?.id).toBe('g2');
    expect(screen.getByRole('button', { name: /Projekt für diesen Chat/ })).toHaveTextContent(
      'Verkehr'
    );
  });

  it('filters by the search field', async () => {
    const user = userEvent.setup();
    renderPicker();
    await user.click(screen.getByRole('button', { name: /Projekt für diesen Chat/ }));
    await user.type(screen.getByRole('searchbox', { name: 'Projekte durchsuchen' }), 'verk');
    const menu = screen.getByRole('menu', { name: 'Projekt' });
    expect(
      within(menu)
        .getAllByRole('menuitemradio')
        .map((el) => el.textContent)
    ).toEqual(['Verkehr']);
  });

  it('offers „Neues Projekt" when the host can create one', async () => {
    const user = userEvent.setup();
    const onCreateProject = vi.fn();
    renderPicker({ onCreateProject });
    await user.click(screen.getByRole('button', { name: /Projekt für diesen Chat/ }));
    await user.click(screen.getByRole('menuitem', { name: 'Neues Projekt' }));
    expect(onCreateProject).toHaveBeenCalledOnce();
  });

  it('renders nothing once the chat has messages', () => {
    state.isEmpty = false;
    const { container } = renderPicker();
    expect(container).toBeEmptyDOMElement();
  });
});
