import { decodeSiteDraft } from '@gruenerator/contracts/site-ydoc';
import { screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';

import { renderWithDraft } from '../../../test/renderWithDraft';

const auth = vi.hoisted(() => ({ locale: 'de-DE' }));
vi.mock('../../../SitesContext', () => ({
  useAuth: () => ({ user: { id: 'u1', locale: auth.locale } }),
}));

import { VariantPicker } from './VariantPicker';

const picker = (
  <>
    <h3 id="farben">Farben</h3>
    <VariantPicker labelledBy="farben" />
  </>
);

describe('VariantPicker', () => {
  afterEach(() => {
    auth.locale = 'de-DE';
  });

  it('choosing Hell writes variant', async () => {
    const { user, ydoc } = renderWithDraft(picker, { variant: 'dunkel' });
    expect(screen.getByRole('radiogroup', { name: 'Farben' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Dunkel' })).toBeChecked();
    await user.click(screen.getByRole('radio', { name: 'Hell' }));
    expect(decodeSiteDraft(ydoc).variant).toBe('hell');
    expect(screen.getByRole('radio', { name: 'Hell' })).toBeChecked();
  });

  it('keeps the choice when the selected item is pressed again', async () => {
    const { user, ydoc } = renderWithDraft(picker, { variant: 'leuchtend' });
    await user.click(screen.getByRole('radio', { name: 'Leuchtend' }));
    expect(decodeSiteDraft(ydoc).variant).toBe('leuchtend');
  });

  it('paints each field from the palette of the country', () => {
    const ground = (name: string) =>
      screen
        .getByRole('radio', { name })
        .closest('label')!
        .querySelector<HTMLElement>('[data-swatch]')!.style.backgroundColor;
    const de = renderWithDraft(picker);
    expect(['Dunkel', 'Hell', 'Leuchtend'].map(ground)).toEqual([
      'rgb(0, 85, 56)',
      'rgb(245, 241, 233)',
      'rgb(0, 204, 79)',
    ]);
    de.unmount();
    auth.locale = 'de-AT';
    renderWithDraft(picker);
    expect(ground('Dunkel')).toBe('rgb(37, 118, 57)');
  });

  it('has no axe violations', async () => {
    const { container } = renderWithDraft(picker);
    expect(await axe(container)).toHaveNoViolations();
  });
});
