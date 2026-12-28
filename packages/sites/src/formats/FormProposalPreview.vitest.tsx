import { fireEvent, render, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../components/media/unsplashCredits', () => ({ useUnsplashCredits: () => new Map() }));

import { FormProposalPreview } from './FormProposalPreview';

import type { SiteFormProposal } from '@gruenerator/contracts';

const PROPOSAL: SiteFormProposal = {
  kind: 'card',
  designs: ['karte', 'bild', 'plakat'],
  page: { name: 'Kim Beispiel' },
  suggestions: [
    {
      id: 's1',
      field: 'funktion',
      value: 'Stadträtin in Musterstadt',
      origin: { kind: 'site', label: 'Alte Seite' },
      preselected: false,
    },
  ],
};

/** jsdom lays nothing out; the preview only draws once it knows its width. */
function giveWidth(width: number) {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(private readonly callback: ResizeObserverCallback) {}
      observe() {
        this.callback([{ contentRect: { width } } as ResizeObserverEntry], this as never);
      }
      unobserve() {}
      disconnect() {}
    }
  );
}

afterEach(() => vi.unstubAllGlobals());

async function drawn(suggestionIds: string[]) {
  giveWidth(195);
  const view = render(
    <FormProposalPreview
      proposal={PROPOSAL}
      choice={{ design: 'karte', suggestionIds }}
      locale="de-DE"
    />
  );
  const frame = view.container.querySelector('iframe')!;
  fireEvent.load(frame);
  await waitFor(() => expect(frame.contentDocument!.body.textContent).toContain('Kim Beispiel'));
  return { ...view, frame };
}

describe('FormProposalPreview', () => {
  it('draws the page with the person’s name at phone size', async () => {
    const { frame } = await drawn([]);
    expect(frame.parentElement).toHaveStyle({ width: '390px', height: '844px' });
    expect(frame.contentDocument!.body.textContent).not.toContain('Stadträtin in Musterstadt');
  });

  it('adds the ticked suggestions', async () => {
    const { frame } = await drawn(['s1']);
    expect(frame.contentDocument!.body.textContent).toContain('Stadträtin in Musterstadt');
  });
});
