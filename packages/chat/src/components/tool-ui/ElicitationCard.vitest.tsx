/** Frage eines verbundenen Dienstes: Absender, Formular, Adresse, Ausgang. */
import { type McpElicitation } from '@gruenerator/contracts';
import { DEFAULT_INSTANCE_ID } from '@gruenerator/shared/instances';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { setMentionInstance } from '../../lib/instanceState';
import { axe } from '../../test-utils';

import { ElicitationCard } from './ElicitationCard';

const answerElicitation = vi.hoisted(() => vi.fn());
vi.mock('../../lib/mcpElicitation', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  answerElicitation,
}));

const base = {
  elicitationId: '7b1f5a53-6f0e-4b5e-9f5e-0f6f3f1f2a11',
  serverName: 'Demo',
  message: 'Wohin soll das?',
  timeoutSeconds: 180,
};
const form: McpElicitation = {
  ...base,
  mode: 'form',
  fields: [
    { name: 'ort', type: 'text', label: 'Ort', required: true },
    { name: 'anzahl', type: 'number', label: 'Anzahl', required: false, integer: true },
    { name: 'eilig', type: 'boolean', label: 'Eilig', required: false, default: true },
    {
      name: 'farbe',
      type: 'select',
      label: 'Farbe',
      required: true,
      options: [{ value: 'g', label: 'Grün' }],
    },
    {
      name: 'tage',
      type: 'multiselect',
      label: 'Tage',
      required: false,
      options: [
        { value: 'mo', label: 'Montag' },
        { value: 'di', label: 'Dienstag' },
      ],
    },
  ],
};
const url: McpElicitation = { ...base, mode: 'url', url: 'https://demo.example/a?b=c' };

describe('ElicitationCard', () => {
  beforeEach(() => {
    answerElicitation.mockReset().mockResolvedValue({ status: 'sent' });
  });

  it('nennt den Dienst als Absender und warnt vor Passwörtern', async () => {
    const { container } = render(<ElicitationCard elicitation={form} isRunning />);
    expect(screen.getByText('Demo fragt dich')).toBeTruthy();
    expect(screen.getByText(/nicht vom Grünerator/)).toBeTruthy();
    expect(screen.getByText(/keine Passwörter/)).toBeTruthy();
    expect(await axe(container)).toHaveNoViolations();
  });

  it('nennt in Greendesk den Namen des Produkts', () => {
    setMentionInstance('greendesk');
    try {
      const { container } = render(
        <>
          <ElicitationCard elicitation={form} isRunning />
          <ElicitationCard elicitation={url} isRunning />
        </>
      );
      expect(container.textContent).toContain('nicht von Greendesk');
      expect(container.textContent).not.toContain('Grünerator');
    } finally {
      setMentionInstance(DEFAULT_INSTANCE_ID);
    }
  });

  it('schickt die Werte in den Typen des Dienstes', async () => {
    const user = userEvent.setup();
    render(<ElicitationCard elicitation={form} isRunning />);
    await user.type(screen.getByLabelText('Ort'), 'Kiel');
    await user.type(screen.getByLabelText(/Anzahl/), '3');
    await user.selectOptions(screen.getByLabelText('Farbe'), 'g');
    await user.click(screen.getByLabelText('Dienstag'));
    await user.click(screen.getByRole('button', { name: 'Antwort senden' }));

    expect(answerElicitation).toHaveBeenCalledWith(base.elicitationId, {
      action: 'accept',
      content: { ort: 'Kiel', anzahl: 3, eilig: true, farbe: 'g', tage: ['di'] },
    });
    expect(await screen.findByText('Antwort gesendet')).toBeTruthy();
  });

  it('lehnt ab, ohne Eingaben mitzuschicken', async () => {
    const user = userEvent.setup();
    render(<ElicitationCard elicitation={form} isRunning />);
    await user.click(screen.getByRole('button', { name: 'Ablehnen' }));
    expect(answerElicitation).toHaveBeenCalledWith(base.elicitationId, { action: 'decline' });
    expect(await screen.findByText('Abgelehnt')).toBeTruthy();
  });

  it('zeigt die ganze Adresse und meldet erst den Klick', async () => {
    const user = userEvent.setup();
    const { container } = render(<ElicitationCard elicitation={url} isRunning />);
    expect(screen.getByText('https://demo.example/a?b=c')).toBeTruthy();
    expect(await axe(container)).toHaveNoViolations();
    expect(answerElicitation).not.toHaveBeenCalled();

    const link = screen.getByRole('link', { name: 'Seite öffnen' });
    expect(link.getAttribute('rel')).toContain('noopener');
    link.addEventListener('click', (e) => e.preventDefault());
    await user.click(link);
    expect(answerElicitation).toHaveBeenCalledWith(base.elicitationId, { action: 'accept' });
  });

  it('behält die Eingaben, wenn das Senden scheitert', async () => {
    answerElicitation.mockResolvedValue({ status: 'error', message: '„Ort“ fehlt.' });
    const user = userEvent.setup();
    render(<ElicitationCard elicitation={form} isRunning />);
    await user.type(screen.getByLabelText('Ort'), 'Kiel');
    await user.selectOptions(screen.getByLabelText('Farbe'), 'g');
    await user.click(screen.getByRole('button', { name: 'Antwort senden' }));
    expect((await screen.findAllByText('„Ort“ fehlt.')).length).toBeGreaterThan(0);
    expect((screen.getByLabelText('Ort') as HTMLInputElement).value).toBe('Kiel');
  });

  it('ist nach dem Zug oder nach Ablauf nicht mehr beantwortbar', () => {
    const { rerender } = render(<ElicitationCard elicitation={form} isRunning={false} />);
    expect(screen.getByText('Nicht mehr offen')).toBeTruthy();
    rerender(<ElicitationCard elicitation={{ ...form, outcome: 'timeout' }} isRunning />);
    expect(screen.getByText('Nicht rechtzeitig beantwortet')).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });
});
