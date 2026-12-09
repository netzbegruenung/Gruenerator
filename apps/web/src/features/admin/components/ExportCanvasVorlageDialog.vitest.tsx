import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { renderWithProviders, screen } from '../../../test-utils';

import { canvasIdFrom, ExportCanvasVorlageDialog } from './ExportCanvasVorlageDialog';

const ID = '3f2b8c1e-4d5a-4b6c-8d7e-9f0a1b2c3d4e';

describe('canvasIdFrom', () => {
  it('reads the id from an editor link or takes the bare id', () => {
    expect(canvasIdFrom(`https://gruenerator.eu/studio/canvas/${ID}?tab=design`)).toBe(ID);
    expect(canvasIdFrom(`  ${ID.toUpperCase()} `)).toBe(ID);
    expect(canvasIdFrom('https://gruenerator.eu/studio/canvas/')).toBeNull();
  });
});

describe('ExportCanvasVorlageDialog', () => {
  it('exports only once the link names a canvas and a title is set', async () => {
    const user = userEvent.setup();
    renderWithProviders(<ExportCanvasVorlageDialog open onOpenChange={() => {}} />);
    const submit = screen.getByRole('button', { name: 'Exportieren' });

    await user.type(screen.getByLabelText('Titel'), 'Plakat Klima');
    await user.type(screen.getByLabelText('Link zum Canvas'), 'https://gruenerator.eu/studio');
    expect(screen.getByLabelText('Link zum Canvas')).toHaveAccessibleDescription(
      'Im Link steht keine Canvas-ID.'
    );
    expect(submit).toBeDisabled();

    await user.type(screen.getByLabelText('Link zum Canvas'), `/canvas/${ID}`);
    expect(screen.queryByText('Im Link steht keine Canvas-ID.')).toBeNull();
    expect(submit).toBeEnabled();
  });
});
