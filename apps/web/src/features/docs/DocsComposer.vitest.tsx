import { beforeEach, describe, expect, it, vi } from 'vitest';

import { DocsComposer } from './DocsComposer';

import { renderWithProviders, screen } from '@/test-utils';

const navigate = vi.fn();
vi.mock('react-router-dom', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useNavigate: () => navigate,
}));

const setPendingDraft = vi.fn();
vi.mock('@gruenerator/chat/stores', () => ({
  useAgentStore: { getState: () => ({ setPendingDraft }) },
}));

const LABEL = 'Inhalte und Werkzeuge durchsuchen';

function setup() {
  const { user } = renderWithProviders(
    <DocsComposer
      items={[{ id: 'd1', title: 'Antrag Radwege', kind: 'doc', openPath: '/office/d1' }]}
      featureIndex={[]}
      placeholder="Inhalte & Werkzeuge suchen"
    />
  );
  return { user };
}

// `navigate` and `setPendingDraft` live at module scope — without this, a later
// case reads the previous case's calls.
beforeEach(() => vi.clearAllMocks());

describe('DocsComposer field height', () => {
  it('does not collapse the field while it is not rendered (hidden tab panel)', () => {
    setup();
    // jsdom lays nothing out: no client rects and scrollHeight 0, like display:none.
    expect(screen.getByLabelText(LABEL).style.height).not.toBe('0px');
  });
});

describe('DocsComposer — Suche (Arbeiten-Tab)', () => {
  it('finds a document by title', async () => {
    const { user } = setup();
    await user.type(screen.getByLabelText(LABEL), 'Antrag');
    expect(await screen.findByText('Antrag Radwege')).toBeInTheDocument();
    expect(screen.queryByText(/mit KI erstellen/)).not.toBeInTheDocument();
  });

  it('opens the highlighted hit with Enter', async () => {
    const { user } = setup();
    await user.type(screen.getByLabelText(LABEL), 'Antrag{Enter}');
    expect(navigate).toHaveBeenCalledWith('/office/d1');
  });

  it('says so when nothing matches', async () => {
    const { user } = setup();
    await user.type(screen.getByLabelText(LABEL), 'Xylophon');
    expect(await screen.findByText('Keine Treffer für „Xylophon“')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Suchen' })).toBeDisabled();
  });

  it('offers the chat for a question and hands the text over as a draft', async () => {
    const { user } = setup();
    const question = 'Wie hoch ist der CO2-Preis im Jahr 2027?';
    await user.type(screen.getByLabelText(LABEL), question);
    await user.click(await screen.findByRole('button', { name: /Im Chat fragen/ }));
    expect(setPendingDraft).toHaveBeenCalledWith(question);
    expect(navigate).toHaveBeenCalledWith('/chat');
  });
});
