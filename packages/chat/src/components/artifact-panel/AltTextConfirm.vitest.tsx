import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AltTextConfirm } from './AltTextConfirm';

const generateSlideAltTexts = vi.hoisted(() => vi.fn());

vi.mock('@gruenerator/shared/api', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  getContractsClient: () => ({ texte: { generateSlideAltTexts } }),
}));

describe('AltTextConfirm', () => {
  beforeEach(() => {
    generateSlideAltTexts.mockReset();
  });

  it('applies the suggestion only after the person confirms it', async () => {
    generateSlideAltTexts.mockResolvedValue({
      status: 200,
      body: { altTexts: ['Grünes Sharepic mit dem Satz „Mehr Radwege“.'] },
    });
    const onConfirm = vi.fn();
    render(
      <AltTextConfirm
        imageBase64="data:image/png;base64,AAA"
        texts={['Mehr Radwege']}
        onConfirm={onConfirm}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Alt-Text vorschlagen' }));

    const field = await screen.findByRole('textbox', { name: 'Alt-Text' });
    expect(field).toHaveValue('Grünes Sharepic mit dem Satz „Mehr Radwege“.');
    expect(generateSlideAltTexts).toHaveBeenCalledWith({
      body: { slides: [{ imageBase64: 'data:image/png;base64,AAA', texts: ['Mehr Radwege'] }] },
    });
    // A suggestion is not yet the alt text.
    expect(onConfirm).not.toHaveBeenCalled();

    fireEvent.change(field, { target: { value: 'Sharepic: „Mehr Radwege“ auf grünem Grund.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Übernehmen' }));

    expect(onConfirm).toHaveBeenCalledWith('Sharepic: „Mehr Radwege“ auf grünem Grund.');
    expect(screen.getByText('Sharepic: „Mehr Radwege“ auf grünem Grund.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Alt-Text kopieren' })).toBeInTheDocument();
  });

  it('discarding a suggestion leaves the alt text unset', async () => {
    generateSlideAltTexts.mockResolvedValue({ status: 200, body: { altTexts: ['Vorschlag'] } });
    const onConfirm = vi.fn();
    render(<AltTextConfirm imageBase64="x" texts={[]} onConfirm={onConfirm} />);

    fireEvent.click(screen.getByRole('button', { name: 'Alt-Text vorschlagen' }));
    await screen.findByRole('textbox', { name: 'Alt-Text' });
    fireEvent.click(screen.getByRole('button', { name: 'Verwerfen' }));

    expect(onConfirm).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Alt-Text vorschlagen' })).toBeInTheDocument();
  });

  it('says so when no suggestion could be made', async () => {
    generateSlideAltTexts.mockResolvedValue({ status: 200, body: { altTexts: [null] } });
    render(<AltTextConfirm imageBase64="x" texts={[]} onConfirm={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: 'Alt-Text vorschlagen' }));

    const field = await screen.findByRole('textbox', { name: 'Alt-Text' });
    expect(field).toHaveValue('');
    await waitFor(() =>
      expect(field).toHaveAccessibleDescription(
        'Kein Vorschlag möglich. Du kannst den Alt-Text selbst schreiben.'
      )
    );
  });
});
