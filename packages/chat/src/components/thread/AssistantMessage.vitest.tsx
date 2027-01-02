/**
 * Der leise Evidenz-Hinweis unter der Antwort.
 *
 * Gemockt wird NUR `@assistant-ui/react` — die Naht zwischen Laufzeit und
 * Komponente. Alles darunter rendert echt, damit die deutsche Kopie und das
 * Markup dieser Datei geprüft sind und nicht die einer Attrappe. Die Nachricht
 * trägt bewusst keine Textteile: dann ist `showActions` falsch und die
 * Aktionsleiste bleibt aus dem Weg, ohne dass sie mitgemockt werden müsste.
 *
 * Die axe-Zusicherung ist die Aussage, dass der Absatz KEIN `role`/`aria-*`
 * braucht: er ist Fliesstext neben der Antwort, keine Statusmeldung.
 */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { axe } from '../../test-utils';

const h = vi.hoisted(() => ({
  message: {
    id: 'm1',
    role: 'assistant',
    content: [] as Array<{ type: string }>,
    status: { type: 'complete' },
    metadata: { custom: {} as Record<string, unknown> },
    createdAt: undefined as Date | undefined,
  },
  thread: { messages: [] as unknown[], capabilities: { reload: true, edit: true } },
}));

vi.mock('@assistant-ui/react', () => ({
  useAuiState: (selector: (s: unknown) => unknown) =>
    selector({ message: h.message, thread: h.thread }),
  useAui: () => ({ message: { reload: vi.fn() } }),
  groupPartByType: () => () => [],
  MessagePrimitive: {
    Root: ({ children }: { children?: unknown }) => children ?? null,
    Parts: () => null,
    GroupedParts: () => null,
    Error: () => null,
  },
  ErrorPrimitive: { Root: () => null, Message: () => null },
  ActionBarPrimitive: { Root: () => null },
}));
vi.mock('../message-parts/MessageActions', () => ({
  MessageActions: () => <div data-testid="message-actions" />,
}));

const { AssistantMessage } = await import('./AssistantMessage');
const { markMemoryUpdated } = await import('../../stores/memoryUpdateStore');
const { useChatConfigStore } = await import('../../stores/chatConfigStore');
const { ChatMessageActionsContext } = await import('./chatDensityContext');

const EVIDENCE_MESSAGE =
  'Zu dieser Frage habe ich im Notebook wenig Passendes gefunden — bitte die angegebenen Quellen prüfen.';

function renderWith(
  custom: Record<string, unknown>,
  status: { type: string } = { type: 'complete' }
) {
  h.message.metadata = { custom };
  h.message.status = status;
  return render(<AssistantMessage />);
}

describe('AssistantMessage — evidenceWeak', () => {
  it('zeigt den Satz, den der Server geschickt hat', () => {
    renderWith({ evidenceWeak: EVIDENCE_MESSAGE });
    expect(screen.getByText(EVIDENCE_MESSAGE)).toBeInTheDocument();
  });

  it('zeigt nichts ohne das Feld', () => {
    renderWith({});
    expect(screen.queryByText(EVIDENCE_MESSAGE)).toBeNull();
  });

  it('zeigt den Satz nicht, solange die Antwort noch streamt', () => {
    // Der Server schickt `evidence_weak` direkt nach `search_complete`, also
    // noch vor dem ersten Token — ungegated stünde der Satz allein über einer
    // leeren Antwort.
    renderWith({ evidenceWeak: EVIDENCE_MESSAGE }, { type: 'running' });
    expect(screen.queryByText(EVIDENCE_MESSAGE)).toBeNull();
  });

  it('beanstandet axe nicht', async () => {
    const { container } = renderWith({ evidenceWeak: EVIDENCE_MESSAGE });
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe('AssistantMessage — action row', () => {
  const withText = (actions?: boolean) => {
    h.message.metadata = { custom: {} };
    h.message.status = { type: 'complete' };
    h.message.content = [{ type: 'text', text: 'Fertig.' } as { type: string }];
    const message = <AssistantMessage />;
    return render(
      actions === undefined ? (
        message
      ) : (
        <ChatMessageActionsContext.Provider value={actions}>
          {message}
        </ChatMessageActionsContext.Provider>
      )
    );
  };
  afterEach(() => {
    h.message.content = [];
  });

  it('shows the actions under a finished answer by default', () => {
    withText();
    expect(screen.getByTestId('message-actions')).toBeInTheDocument();
  });

  it('leaves them out where the surface turns them off', () => {
    withText(false);
    expect(screen.queryByTestId('message-actions')).toBeNull();
  });
});

describe('AssistantMessage — „Gedächtnis aktualisiert"', () => {
  const LABEL = 'Gedächtnis aktualisiert';
  afterEach(() => useChatConfigStore.getState().configure({}));

  it('shows after a reload and opens the memories', async () => {
    const onOpenMemorySettings = vi.fn();
    useChatConfigStore.getState().configure({ onOpenMemorySettings });
    const { container } = renderWith({ memoryUpdated: true });
    fireEvent.click(screen.getByRole('button', { name: LABEL }));
    expect(onOpenMemorySettings).toHaveBeenCalledTimes(1);
    expect(await axe(container)).toHaveNoViolations();
  });

  it('appears on the live answer once the server reports it, and only there', () => {
    renderWith({ persistedMessageId: 'live-1' });
    act(() => markMemoryUpdated('another-answer'));
    expect(screen.queryByText(LABEL)).toBeNull();
    act(() => markMemoryUpdated('live-1'));
    expect(screen.getByText(LABEL)).toBeInTheDocument();
  });
});

describe('AssistantMessage — what was kept stays out of the chat', () => {
  afterEach(() => {
    h.message.metadata = { custom: {} };
  });

  it('renders nothing about memory, even for an older row that still carries memoryChanges', () => {
    h.message.metadata = {
      custom: {
        memoryChanges: [{ id: 'mem1', kind: 'fakt', text: 'Ist Stadträtin.', action: 'added' }],
      },
    };
    h.message.status = { type: 'complete' };
    render(<AssistantMessage />);
    expect(screen.queryByText(/Ist Stadträtin/)).toBeNull();
    expect(screen.queryByText(/Gemerkt/)).toBeNull();
    expect(screen.queryByRole('button', { name: /vergessen/i })).toBeNull();
  });
});

describe('AssistantMessage — loading icon', () => {
  const animal = (root: HTMLElement) => root.querySelector('.friend-loading');

  it("waits with the friend's animal in a friend's chat", () => {
    const { container } = renderWith({ agentId: 'gruenerator-friend-social' }, { type: 'running' });
    expect(animal(container)).not.toBeNull();
  });

  it('stops the animation once the answer is finished', () => {
    const { container } = renderWith({ agentId: 'gruenerator-friend-social' });
    expect(container.querySelector('.friend-figure')).not.toBeNull();
    expect(animal(container)).toBeNull();
  });

  it('keeps the cog everywhere else', () => {
    const { container } = renderWith({}, { type: 'running' });
    expect(container.querySelector('.friend-figure')).toBeNull();
  });
});

/**
 * #6121: the person's pick used to draw a badge above the answer and the
 * server's `recipesUsed` a line below it, and the two disagreed.
 */
describe('AssistantMessage — one recipe display', () => {
  const pr = { agentId: 'gruenerator-oeffentlichkeitsarbeit' };
  const insta = { mention: 'instagram', title: 'Instagram', source: 'system' };
  const done = (...recipesUsed: unknown[]) => ({
    streamMetadata: { intent: 'direct', searchCount: 0, recipesUsed },
  });
  const agentBadge = () => screen.queryByText('Öffentlichkeitsarbeit');

  it('does not show a picked recipe the server dropped', () => {
    renderWith({ ...pr, agentMention: 'instagram', ...done() });
    expect(screen.queryByText('Instagram')).toBeNull();
    expect(screen.queryByText('Rezept:')).toBeNull();
    expect(agentBadge()).toBeInTheDocument();
  });

  it('shows an applied recipe exactly once, next to the agent', async () => {
    const { container } = renderWith({ ...pr, agentMention: 'instagram', ...done(insta) });
    expect(screen.getAllByText(/Instagram/)).toHaveLength(1);
    expect(screen.getAllByText('Rezept:')).toHaveLength(1);
    expect(agentBadge()).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });

  it('shows a recipe the model loaded itself while the answer streams', () => {
    renderWith({ recipesUsed: [insta] }, { type: 'running' });
    expect(screen.getByText('Instagram')).toBeInTheDocument();
  });

  it('lets the final list replace the live one', () => {
    renderWith({ recipesUsed: [insta], ...done({ mention: 'facebook', title: 'Facebook' }) });
    expect(screen.queryByText('Instagram')).toBeNull();
    expect(screen.getByText('Facebook')).toBeInTheDocument();
  });

  it('names a transfer turn once although agent and recipe share the title', () => {
    renderWith({
      agentId: 'gruenerator-leichte-sprache',
      agentMention: 'leichte-sprache',
      ...done({ mention: 'leichte-sprache', title: 'Leichte Sprache' }),
    });
    expect(screen.getAllByText('Leichte Sprache')).toHaveLength(1);
  });

  it('after a reload shows the recipe that ran, not the first one of its agent', () => {
    // No `agentMention`: a reload restores only the agent id.
    renderWith({ ...pr, ...done({ mention: 'linkedin', title: 'LinkedIn' }) });
    expect(screen.getByText('LinkedIn')).toBeInTheDocument();
    expect(screen.queryByText('Pressemitteilung')).toBeNull();
    expect(agentBadge()).toBeInTheDocument();
  });

  it('shows recipes of the default agent and own recipes, without an agent badge', () => {
    renderWith({
      agentId: 'gruenerator-universal',
      ...done(
        { mention: 'eigenes-default', title: 'Standard-Rezept', source: 'system' },
        { mention: 'mein-stil', title: 'Mein Stil', source: 'user', id: 'u1' }
      ),
    });
    expect(screen.getByText('Standard-Rezept')).toBeInTheDocument();
    expect(screen.getByText('Mein Stil')).toBeInTheDocument();
    expect(screen.queryByText('Universal Assistent')).toBeNull();
  });

  it('gives friends and plain turns no badge', () => {
    renderWith({ agentId: 'gruenerator-friend-social' });
    expect(screen.queryByText('Soli')).toBeNull();
    expect(screen.queryByText('Rezept:')).toBeNull();
  });
});
