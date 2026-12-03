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
import { render, screen } from '@testing-library/react';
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
const { CurrentUserContext } = await import('../../context/CurrentUserContext');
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

describe('AssistantMessage — „Vergessen" only for the turn’s author', () => {
  const CHANGE = { id: 'mem1', kind: 'fakt', text: 'Ist Stadträtin.', action: 'added' };
  const renderAs = (viewer: string) => {
    h.message.metadata = { custom: { memoryChanges: [CHANGE] } };
    h.message.status = { type: 'complete' };
    h.thread.messages = [
      { id: 'u1', role: 'user', metadata: { custom: { senderId: 'anna' } } },
      { id: 'm1', role: 'assistant', metadata: {} },
    ];
    return render(
      <CurrentUserContext.Provider value={viewer}>
        <AssistantMessage />
      </CurrentUserContext.Provider>
    );
  };
  afterEach(() => {
    h.thread.messages = [];
  });

  it('offers it to the person who sent the turn', () => {
    renderAs('anna');
    expect(screen.getByText('Gemerkt: Ist Stadträtin.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Erinnerung vergessen' })).toBeInTheDocument();
  });

  it('hides it from a teammate reading the same thread (their DELETE would 404)', () => {
    renderAs('ben');
    expect(screen.getByText('Gemerkt: Ist Stadträtin.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Erinnerung vergessen' })).toBeNull();
  });
});
