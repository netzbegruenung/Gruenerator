import { decodeSiteDraft, setSiteField } from '@gruenerator/contracts/site-ydoc';
import { act, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { BASE_DRAFT, blocksOf } from '../../../draft/testDoc';
import { renderWithDraft } from '../../../test/renderWithDraft';

import { ContactSectionEditor } from './ContactSectionEditor';

vi.mock('../common/ImageUpload', () => ({ ImageUpload: () => null }));

// The standard page of the test draft has one contact block; its id comes from the seed.
const CONTACT = blocksOf(BASE_DRAFT).find((block) => block.type === 'contact')!.id;

describe('ContactSectionEditor', () => {
  it('typing a phone number writes contact_phone (#5801)', async () => {
    const { user, ydoc } = renderWithDraft(<ContactSectionEditor blockId={CONTACT} />);
    const phone = screen.getByLabelText('Telefon');
    expect(phone).toHaveAttribute('type', 'tel');
    expect(phone).toHaveAttribute('maxlength', '40');
    await user.type(phone, '030 123');
    expect(decodeSiteDraft(ydoc).contact_phone).toBe('030 123');
  });

  it('shows a stored phone number and follows remote changes', () => {
    const { ydoc } = renderWithDraft(<ContactSectionEditor blockId={CONTACT} />, {
      contact_phone: '040 99',
    });
    expect(screen.getByLabelText('Telefon')).toHaveValue('040 99');
    act(() => setSiteField(ydoc, 'contact_phone', '050 1'));
    expect(screen.getByLabelText('Telefon')).toHaveValue('050 1');
  });

  it('holds the social media links of the site', async () => {
    const { user, ydoc } = renderWithDraft(<ContactSectionEditor blockId={CONTACT} />);
    await user.type(screen.getByLabelText('Instagram'), 'https://instagram.com/anna');
    expect(decodeSiteDraft(ydoc).social_links).toEqual({
      instagram: 'https://instagram.com/anna',
    });
  });

  it('has no address field', () => {
    renderWithDraft(<ContactSectionEditor blockId={CONTACT} />);
    expect(screen.queryByLabelText('Adresse')).toBeNull();
  });

  it('leaves the background to the BlockForm background control (rendered once there)', () => {
    renderWithDraft(<ContactSectionEditor blockId={CONTACT} />);
    expect(screen.queryByText('Hintergrundbild')).toBeNull();
    expect(screen.queryByText('Hintergrund')).toBeNull();
  });
});
