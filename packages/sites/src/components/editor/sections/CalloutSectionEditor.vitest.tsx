import { decodeSiteDraft } from '@gruenerator/contracts/site-ydoc';
import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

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
  const block = decodeSiteDraft(ydoc).blocks.find((b) => b.id === 'ca');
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
});
