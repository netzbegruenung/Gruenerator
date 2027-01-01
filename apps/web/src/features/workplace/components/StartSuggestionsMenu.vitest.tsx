import { type StartSuggestionsResponse } from '@gruenerator/contracts';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { axe, renderWithProviders, screen, waitFor } from '../../../test-utils';

import { StartSuggestionsMenu } from './StartSuggestionsMenu';

const list = vi.hoisted(() => vi.fn());
const setText = vi.hoisted(() => vi.fn());
const send = vi.hoisted(() => vi.fn());

vi.mock('@gruenerator/shared/api', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  getContractsClient: () => ({ startSuggestions: { list } }),
}));
vi.mock('@assistant-ui/react', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useAui: () => ({ composer: { setText, send } }),
}));

const READY: StartSuggestionsResponse = {
  status: 'ready',
  suggestions: [
    { text: 'Pressemitteilung zum Kita-Antrag', kind: 'text' },
    { text: 'Sharepic zur Radwege-Forderung', kind: 'image' },
    { text: 'Was sagt unser Programm zu Schulstraßen?', kind: 'research' },
  ],
};

const serve = (body: StartSuggestionsResponse) => ({ status: 200, body });

beforeEach(() => {
  list.mockReset();
  setText.mockReset();
  send.mockReset();
});

describe('StartSuggestionsMenu', () => {
  it('lists the suggestions in a menu', async () => {
    list.mockResolvedValue(serve(READY));
    const { user } = renderWithProviders(<StartSuggestionsMenu />);
    await user.click(await screen.findByRole('button', { name: 'Vorschläge' }));
    const items = await screen.findAllByRole('menuitem');
    expect(items.map((i) => i.textContent)).toEqual(READY.suggestions.map((s) => s.text));
  });

  it('puts the picked text into the composer without sending', async () => {
    list.mockResolvedValue(serve(READY));
    const { user } = renderWithProviders(<StartSuggestionsMenu />);
    await user.click(await screen.findByRole('button', { name: 'Vorschläge' }));
    await user.click(
      await screen.findByRole('menuitem', { name: 'Pressemitteilung zum Kita-Antrag' })
    );
    expect(setText).toHaveBeenCalledWith('Pressemitteilung zum Kita-Antrag');
    expect(send).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument());
  });

  it('does not move focus on hover, so the items do not re-render', async () => {
    list.mockResolvedValue(serve(READY));
    const { user } = renderWithProviders(<StartSuggestionsMenu />);
    await user.click(await screen.findByRole('button', { name: 'Vorschläge' }));
    const [, second] = await screen.findAllByRole('menuitem');
    const focusedBefore = document.activeElement;
    await user.hover(second);
    expect(document.activeElement).toBe(focusedBefore);
    expect(second).not.toHaveAttribute('data-highlighted');
  });

  it('renders nothing when the request fails', async () => {
    list.mockResolvedValue({ status: 500, body: { message: 'kaputt' } });
    renderWithProviders(<StartSuggestionsMenu />);
    await waitFor(() => expect(list).toHaveBeenCalled());
    expect(screen.queryByRole('button', { name: 'Vorschläge' })).not.toBeInTheDocument();
  });

  it('renders nothing, and does not crash, when a 200 carries an unexpected body', async () => {
    list.mockResolvedValue({ status: 200, body: {} });
    renderWithProviders(
      <>
        <StartSuggestionsMenu />
        <p>Rest der Startseite</p>
      </>
    );
    await waitFor(() => expect(list).toHaveBeenCalled());
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.getByText('Rest der Startseite')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Vorschläge' })).not.toBeInTheDocument();
  });

  it('asks again while the server is still generating', async () => {
    list
      .mockResolvedValueOnce(
        serve({ status: 'generating', suggestions: [{ text: 'Startsatz eins', kind: 'text' }] })
      )
      .mockResolvedValue(serve(READY));
    const { user } = renderWithProviders(<StartSuggestionsMenu />);
    await screen.findByRole('button', { name: 'Vorschläge' });
    await waitFor(() => expect(list).toHaveBeenCalledTimes(2), { timeout: 8000 });
    await user.click(screen.getByRole('button', { name: 'Vorschläge' }));
    expect(
      await screen.findByRole('menuitem', { name: 'Sharepic zur Radwege-Forderung' })
    ).toBeInTheDocument();
  }, 10_000);

  it('has no axe violations when open', async () => {
    list.mockResolvedValue(serve(READY));
    const { user, container } = renderWithProviders(<StartSuggestionsMenu />);
    await user.click(await screen.findByRole('button', { name: 'Vorschläge' }));
    await screen.findAllByRole('menuitem');
    expect(await axe(screen.getByRole('menu'))).toHaveNoViolations();
    expect(await axe(container)).toHaveNoViolations();
  });
});
