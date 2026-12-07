import { afterEach, describe, expect, it, vi } from 'vitest';

import { renderWithProviders, screen } from '../../test-utils';

import FeedbackWidget from './FeedbackWidget';

// Der Screenshot läuft beim Öffnen im Hintergrund; in jsdom gibt es nichts zu
// zeichnen, und der echte Aufruf würde den Test nur mit Warnungen fluten.
vi.mock('modern-screenshot', () => ({ domToJpeg: () => Promise.resolve(null) }));

const originalWidth = window.innerWidth;

function setViewportWidth(width: number) {
  Object.defineProperty(window, 'innerWidth', { value: width, configurable: true });
}

afterEach(() => {
  setViewportWidth(originalWidth);
  localStorage.clear();
});

describe('FeedbackWidget', () => {
  it('zeigt die Textpille auf breiten Schirmen', () => {
    setViewportWidth(1280);
    renderWithProviders(<FeedbackWidget variant="text" />);
    expect(screen.getByRole('button', { name: /^Support$/ })).toBeInTheDocument();
  });

  // Tablets und Handys: die Pille überdeckt dort Bedienelemente am Rand — etwa
  // den Stop-Knopf des Chat-Composers —, ohne dass Platz zum Ausweichen bliebe.
  it('schrumpft die Textpille auf Tablet-Breite zum Icon', () => {
    setViewportWidth(820);
    renderWithProviders(<FeedbackWidget variant="text" />);
    expect(screen.getByRole('button', { name: 'Support öffnen' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Support$/ })).not.toBeInTheDocument();
  });

  it('lässt die ausdrückliche Icon-Wahl unangetastet', () => {
    setViewportWidth(1280);
    renderWithProviders(<FeedbackWidget variant="icon" />);
    expect(screen.getByRole('button', { name: 'Support öffnen' })).toBeInTheDocument();
  });

  // Der Knopf schwebt auch über dem Chat — ohne diesen Satz tippen Leute ihn
  // an, als wäre der Dialog ein weiteres Chatfenster.
  it('sagt im Dialog, dass die Nachricht an die Entwicklung geht und keine Antwort kommt', async () => {
    setViewportWidth(1280);
    const { user } = renderWithProviders(<FeedbackWidget variant="text" />);

    await user.click(screen.getByRole('button', { name: /^Support$/ }));

    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('Feedback an die Entwicklung');
    expect(dialog).toHaveTextContent(/kein Chat/);
    expect(dialog).toHaveTextContent(/per E-Mail an die Entwicklung/);
    expect(dialog).toHaveTextContent(/Antwort kommt nicht hier/);
  });

  // WCAG 2.5.7: die Ecke des Knopfs lässt sich ohne Ziehen und ohne Pfeiltasten wählen.
  it('verschiebt den Support-Button über die Auswahl im Dialog', async () => {
    setViewportWidth(1280);
    const { user } = renderWithProviders(<FeedbackWidget variant="text" />);
    const launcher = screen.getByRole('button', { name: /^Support$/ });
    expect(launcher.style.bottom).toBe('1rem');

    await user.click(launcher);
    await user.selectOptions(
      await screen.findByRole('combobox', { name: 'Support-Button anzeigen' }),
      'oben links'
    );

    // Der offene Dialog blendet den Rest der Seite für Hilfstechnik aus; der
    // Knopf wird deshalb über seine Klasse gesucht.
    const moved = document.querySelector<HTMLElement>('.feedback-widget-fab');
    if (!moved) throw new Error('Support-Button fehlt');
    expect(moved.style.top).toBe('1rem');
    expect(moved.style.left).toBe('1rem');
    expect(localStorage.getItem('feedback-launcher-corner')).toBe('top-left');
  });
});
