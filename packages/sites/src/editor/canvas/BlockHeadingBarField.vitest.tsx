import { type SiteBlock } from '@gruenerator/contracts';
import { decodeSiteDraft } from '@gruenerator/contracts/site-ydoc';
import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { blocksOf } from '../../draft/testDoc';
import { renderWithDraft } from '../../test/renderWithDraft';

import { BlockHeadingBarField } from './BlockHeadingBarField';

const blocks: SiteBlock[] = [
  { id: 'hero', type: 'hero' },
  { id: 'contact', type: 'contact', title: 'Kontakt', backgroundImageUrl: '' },
];
const bar = (ydoc: Parameters<typeof decodeSiteDraft>[0]) =>
  blocksOf(decodeSiteDraft(ydoc)).find((block) => block.id === 'contact')?.headingBar;

describe('BlockHeadingBarField', () => {
  it('starts off, writes the bar when switched on and clears it when switched off', async () => {
    const { user, ydoc } = renderWithDraft(<BlockHeadingBarField blockId="contact" />, {
      blocks,
    });
    const toggle = screen.getByRole('switch', { name: 'Strich unter der Überschrift' });
    expect(toggle).not.toBeChecked();
    await user.click(toggle);
    expect(bar(ydoc)).toBe(true);
    await user.click(toggle);
    expect(bar(ydoc)).toBeUndefined();
  });

  it('leaves the switch out for a block without a heading', () => {
    renderWithDraft(<BlockHeadingBarField blockId="hero" />, { blocks });
    expect(screen.queryByRole('switch')).toBeNull();
  });
});
