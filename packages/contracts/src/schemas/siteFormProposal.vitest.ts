import { describe, expect, it } from 'vitest';

import {
  CONFIRM_ACTION_TYPES_APP_1_7_0,
  confirmActionEventSchema,
  confirmActionTypeSchema,
} from './chatStreamEvents.js';
import {
  applyFormSuggestions,
  proposalDesigns,
  proposalFormat,
  proposalSnapshot,
  siteFormProposalSchema,
  type SiteFormProposal,
  type SiteFormSuggestion,
} from './siteFormProposal.js';
import { previewSiteSnapshotSchema, siteHandleCandidates } from './sites.js';

const suggestion = (over: Partial<SiteFormSuggestion>): SiteFormSuggestion => ({
  id: 's1',
  field: 'telefon',
  value: '0171 3920014',
  origin: { kind: 'site', label: 'Kim Beispiel' },
  preselected: false,
  ...over,
});

const card: SiteFormProposal = {
  kind: 'card',
  designs: ['karte', 'bild', 'plakat'],
  page: { name: 'Kim Beispiel', tagline: 'Kreisvorstand Musterstadt' },
  suggestions: [suggestion({})],
};
const links: SiteFormProposal = {
  kind: 'links',
  designs: ['klar', 'plakat', 'kacheln'],
  page: { name: 'Kim Beispiel', links: [{ title: 'Mitmachen', link: 'https://example.org' }] },
  suggestions: [],
};

describe('applyFormSuggestions', () => {
  it('fills an empty field with the ticked suggestion', () => {
    expect(applyFormSuggestions(card.page, card.suggestions, ['s1'])).toEqual({
      ...card.page,
      phone: '0171 3920014',
    });
  });

  it('never replaces what the person said', () => {
    const page = { ...card.page, phone: '030 123' };
    expect(applyFormSuggestions(page, card.suggestions, ['s1'])).toEqual(page);
  });

  it('ignores what is not ticked and ids it does not know', () => {
    expect(applyFormSuggestions(card.page, card.suggestions, [])).toEqual(card.page);
    expect(applyFormSuggestions(card.page, card.suggestions, ['other'])).toEqual(card.page);
  });

  it('takes the first of two ticked values for one field', () => {
    const two = [suggestion({}), suggestion({ id: 's2', value: '0171 0000000' })];
    expect(applyFormSuggestions(card.page, two, ['s2', 's1']).phone).toBe('0171 3920014');
  });

  it('adds a channel beside the ones there are', () => {
    const page = { ...card.page, socialLinks: { instagram: 'https://instagram.com/kim' } };
    const mastodon = suggestion({ field: 'mastodon', value: 'https://gruene.social/@kim' });
    expect(applyFormSuggestions(page, [mastodon], ['s1']).socialLinks).toEqual({
      instagram: 'https://instagram.com/kim',
      mastodon: 'https://gruene.social/@kim',
    });
  });
});

describe('proposalSnapshot', () => {
  it.each([
    ...card.designs.map((d) => [card, d] as const),
    ...links.designs.map((d) => [links, d] as const),
  ])('draws the page of the person in every design', (proposal, design) => {
    const snapshot = proposalSnapshot(proposal, { design, suggestionIds: ['s1'] }, 'de-DE');
    expect(previewSiteSnapshotSchema.safeParse(snapshot).success).toBe(true);
    expect(snapshot.site_title).toBe('Kim Beispiel');
    expect(snapshot.sections.format).toMatchObject({ kind: proposal.kind, design });
  });

  it('shows a ticked suggestion and only a ticked one', () => {
    const phone = (ids: string[]) =>
      proposalSnapshot(card, { design: 'karte', suggestionIds: ids }, 'de-DE').contact_phone;
    expect(phone(['s1'])).toBe('0171 3920014');
    expect(phone([])).toBe('');
  });
});

describe('proposalDesigns', () => {
  it('offers all three, the named one first', () => {
    expect(proposalDesigns('card', card.page)).toEqual(['karte', 'bild', 'plakat']);
    expect(proposalDesigns('card', card.page, 'plakat')).toEqual(['plakat', 'karte', 'bild']);
    expect(proposalDesigns('links', { name: 'Kim' })).toEqual(['klar', 'plakat', 'kacheln']);
  });

  it('leaves out a design that would drop what the person gave', () => {
    expect(proposalDesigns('links', links.page)).toEqual(['klar', 'plakat']);
    const themes = [{ title: 'Verkehr', text: '' }];
    expect(proposalDesigns('links', { name: 'Kim', themes })).toEqual(['klar', 'plakat']);
  });
});

describe('proposalFormat', () => {
  it('keeps the fields of its own kind', () => {
    const page = { ...card.page, intro: 'Hallo', address: 'Marktplatz 4', live: false };
    expect(proposalFormat('card', 'bild', page)).toEqual({
      kind: 'card',
      design: 'bild',
      intro: 'Hallo',
      address: 'Marktplatz 4',
    });
    expect(proposalFormat('links', 'klar', page)).toEqual({
      kind: 'links',
      design: 'klar',
      live: false,
    });
  });
});

describe('the proposal on the wire', () => {
  it('refuses a design of the other form', () => {
    expect(siteFormProposalSchema.safeParse(card).success).toBe(true);
    expect(siteFormProposalSchema.safeParse({ ...card, designs: ['klar'] }).success).toBe(false);
    expect(siteFormProposalSchema.safeParse({ ...links, designs: ['bild'] }).success).toBe(false);
  });

  it('travels on the confirm card, and older cards still parse', () => {
    const event = { actionId: 'a', type: 'create_site_form', title: 'Design wählen' };
    expect(confirmActionEventSchema.parse({ ...event, siteForm: card }).siteForm).toEqual(card);
    expect(confirmActionEventSchema.safeParse(event).success).toBe(true);
  });

  it('is not promised to apps that cannot draw it', () => {
    expect(confirmActionTypeSchema.options).toContain('create_site_form');
    expect(CONFIRM_ACTION_TYPES_APP_1_7_0).not.toContain('create_site_form');
  });
});

describe('siteHandleCandidates', () => {
  it('starts with the name, says the form, then counts', () => {
    expect(siteHandleCandidates('anna').slice(0, 3)).toEqual(['anna', 'anna-2', 'anna-3']);
    expect(siteHandleCandidates('anna', 'links').slice(0, 3)).toEqual([
      'anna',
      'anna-links',
      'anna-links-2',
    ]);
  });

  it('stays within the length of an address', () => {
    const all = siteHandleCandidates('alexandra-henriette-von-muehle', 'karte');
    expect(all[1]).toBe('alexandra-henriette-von-karte');
    expect(all.every((handle) => handle.length <= 30)).toBe(true);
  });
});
