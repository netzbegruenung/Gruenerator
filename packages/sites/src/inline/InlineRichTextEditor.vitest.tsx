import { claimText, SITE_CLAIM_MAX } from '@gruenerator/contracts';
import { decodeSiteDraft, getHeroClaimFragment } from '@gruenerator/contracts/site-ydoc';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { BASE_DRAFT, blocksOf, seededDoc } from '../draft/testDoc';

import InlineRichTextEditor from './InlineRichTextEditor';

const HERO = blocksOf(BASE_DRAFT).find((block) => block.type === 'hero')!.id;
const claimOf = (ydoc: ReturnType<typeof seededDoc>) => {
  const hero = blocksOf(decodeSiteDraft(ydoc)).find((b) => b.id === HERO);
  return hero?.type === 'hero' ? hero.claim : undefined;
};

async function renderClaim() {
  const ydoc = seededDoc();
  render(
    <InlineRichTextEditor
      fragment={getHeroClaimFragment(ydoc, HERO)}
      placeholder="Dein Spruch"
      maxLength={SITE_CLAIM_MAX}
      schema="claim"
    />
  );
  const box = await screen.findByRole('textbox', { name: 'Dein Spruch' });
  act(() => box.focus());
  return { ydoc, user: userEvent.setup() };
}

describe('InlineRichTextEditor with the claim schema', () => {
  it('keeps the claim on one line', async () => {
    const { ydoc, user } = await renderClaim();
    await user.keyboard('Für Berlin{Enter}und mehr');
    expect(claimOf(ydoc)?.content).toHaveLength(1);
    expect(claimText(claimOf(ydoc))).toBe('Für Berlinund mehr');
  });

  it('joins the lines of a paste and cuts it at the claim limit', async () => {
    const { ydoc, user } = await renderClaim();
    await user.paste('Für ein Berlin,\ndas  zusammenhält\n');
    expect(claimText(claimOf(ydoc))).toBe('Für ein Berlin, das zusammenhält');
    await user.paste('x'.repeat(SITE_CLAIM_MAX));
    expect(claimText(claimOf(ydoc))).toHaveLength(SITE_CLAIM_MAX);
  });
});
