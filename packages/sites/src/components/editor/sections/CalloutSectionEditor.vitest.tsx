import { decodeSiteDraft } from '@gruenerator/contracts/site-ydoc';
import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { BASE_DRAFT, blocksOf } from '../../../draft/testDoc';
import { renderWithDraft } from '../../../test/renderWithDraft';

import { CalloutSectionEditor } from './CalloutSectionEditor';

const page = {
  blocks: [
    { id: 'hero', type: 'hero' as const },
    {
      id: 'ca',
      type: 'callout' as const,
      title: 'Mach mit!',
      text: '',
      buttonLabel: 'Mitmachen',
      buttonUrl: '#kontakt',
    },
  ],
};
const link = (ydoc: Parameters<typeof decodeSiteDraft>[0]) => {
  const block = blocksOf(decodeSiteDraft(ydoc)).find((b) => b.id === 'ca');
  return block?.type === 'callout' ? block.buttonUrl : null;
};

describe('CalloutSectionEditor', () => {
  it('writes the typed link and a suggested one to the block', async () => {
    const { user, ydoc } = renderWithDraft(<CalloutSectionEditor blockId="ca" />, page);
    const input = screen.getByLabelText('Link des Knopfs');
    await user.clear(input);
    await user.type(input, 'https://example.org');
    expect(link(ydoc)).toBe('https://example.org');
    await user.click(screen.getByRole('button', { name: 'Spenden' }));
    expect(link(ydoc)).toBe('#spenden');
    expect(screen.getByRole('button', { name: 'Spenden' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('offers the further pages as targets and shows a page link by the page title', async () => {
    const { user, ydoc } = renderWithDraft(<CalloutSectionEditor blockId="ca" />, {
      pages: [
        { ...BASE_DRAFT.pages[0]!, blocks: page.blocks },
        { id: 'p2', slug: 'ueber-mich', title: 'Über mich', blocks: [] },
        { id: 'p3', slug: 'intern', title: 'Intern', hidden: true, blocks: [] },
      ],
    });
    expect(screen.queryByRole('button', { name: 'Unterseite: Intern' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Unterseite: Über mich' }));
    expect(link(ydoc)).toBe('page:p2');
    const input = screen.getByLabelText('Link des Knopfs');
    expect(input).toHaveValue('Unterseite: Über mich');
    expect(input).toHaveAttribute('readonly');
    await user.click(screen.getByRole('button', { name: 'Anderen Link eingeben' }));
    expect(link(ydoc)).toBe('');
    expect(screen.getByLabelText('Link des Knopfs')).not.toHaveAttribute('readonly');
  });
});
