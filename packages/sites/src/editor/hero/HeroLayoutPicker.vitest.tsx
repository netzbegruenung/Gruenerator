import * as contracts from '@gruenerator/contracts';
import { setSiteBlockField } from '@gruenerator/contracts/site-ydoc';
import { act } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../SitesContext', () => ({
  useAuth: () => ({ user: { id: 'u1', locale: 'de-DE' } }),
}));
vi.mock('@gruenerator/contracts', async (importOriginal) => {
  const actual = await importOriginal<typeof contracts>();
  return { ...actual, buildSitePreviewSnapshot: vi.fn(actual.buildSitePreviewSnapshot) };
});

import { type TestDraft } from '../../draft/testDoc';
import { renderWithDraft } from '../../test/renderWithDraft';

import { HeroLayoutPicker } from './HeroLayoutPicker';

const builds = vi.mocked(contracts.buildSitePreviewSnapshot);
const draft: TestDraft = {
  blocks: [
    { id: 'hero', type: 'hero' },
    { id: 'band', type: 'callout', title: 'Mach mit', text: '', buttonLabel: '', buttonUrl: '' },
  ],
};

describe('HeroLayoutPicker', () => {
  it('rebuilds its previews for an edit to the hero, not for one further down the page', () => {
    const { ydoc } = renderWithDraft(
      <HeroLayoutPicker value="portrait" onChange={vi.fn()} labelledBy="label" />,
      draft
    );
    builds.mockClear();
    act(() => {
      setSiteBlockField(ydoc, 'band', 'callout', { title: 'Komm vorbei' });
    });
    expect(builds).not.toHaveBeenCalled();
    act(() => {
      setSiteBlockField(ydoc, 'hero', 'hero', { layout: 'karte' });
    });
    // One preview per look.
    expect(builds).toHaveBeenCalledTimes(contracts.siteHeroLayoutSchema.options.length);
  });
});
