import { claimText, SITE_CLAIM_MAX } from '@gruenerator/contracts';
import { decodeSiteDraft, getHeroClaimFragment } from '@gruenerator/contracts/site-ydoc';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { type Editor } from '@tiptap/react';
import { describe, expect, it } from 'vitest';

import { BASE_DRAFT, blocksOf, seededDoc } from '../../../draft/testDoc';

import ClaimEditor from './ClaimEditor';

const HERO = blocksOf(BASE_DRAFT).find((block) => block.type === 'hero')!.id;
const claimOf = (ydoc: ReturnType<typeof seededDoc>) => {
  const hero = blocksOf(decodeSiteDraft(ydoc)).find((b) => b.id === HERO);
  return hero?.type === 'hero' ? hero.claim : undefined;
};

describe('ClaimEditor', () => {
  it('writes one line and highlights the selected word', async () => {
    const ydoc = seededDoc();
    render(<ClaimEditor fragment={getHeroClaimFragment(ydoc, HERO)} id="claim" />);
    const user = userEvent.setup();
    const box = await screen.findByRole('textbox');
    act(() => box.focus());
    await user.keyboard('Für Berlin{Enter}');
    // jsdom has no layout, so keyboard selection does not reach ProseMirror; Tiptap hangs the
    // editor on its element, and the selection is set the way a mouse drag would leave it.
    const editor = (box as HTMLElement & { editor: Editor }).editor;
    act(() => {
      editor.commands.setTextSelection({ from: 5, to: 11 });
    });
    await user.click(screen.getByRole('button', { name: 'Hervorheben' }));
    expect(claimOf(ydoc)).toEqual({
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'Für ' },
            { type: 'text', text: 'Berlin', marks: [{ type: 'highlight' }] },
          ],
        },
      ],
    });
    expect(screen.getByRole('button', { name: 'Hervorheben' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
  });

  it('joins the lines of a paste into one', async () => {
    const ydoc = seededDoc();
    render(<ClaimEditor fragment={getHeroClaimFragment(ydoc, HERO)} />);
    const user = userEvent.setup();
    const box = await screen.findByRole('textbox');
    act(() => box.focus());
    await user.paste('Für ein Berlin,\ndas  zusammenhält\n');
    expect(claimText(claimOf(ydoc))).toBe('Für ein Berlin, das zusammenhält');
  });

  it('cuts a paste past the limit instead of refusing it', async () => {
    const ydoc = seededDoc();
    render(<ClaimEditor fragment={getHeroClaimFragment(ydoc, HERO)} />);
    const user = userEvent.setup();
    const box = await screen.findByRole('textbox');
    act(() => box.focus());
    await user.paste('x'.repeat(SITE_CLAIM_MAX + 30));
    expect(claimText(claimOf(ydoc))).toBe('x'.repeat(SITE_CLAIM_MAX));
  });
});
