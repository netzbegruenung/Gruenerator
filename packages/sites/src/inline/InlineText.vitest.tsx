import {
  SITE_ABOUT_MAX_LENGTH,
  SITE_ACTION_TEXT_MAX,
  SITE_CARD_TEXT_MAX,
  SITE_CLAIM_MAX,
  SITE_FAQ_ANSWER_MAX_LENGTH,
  SITE_LEAD_MAX,
  SITE_PERSON_NAME_MAX,
  SITE_QUOTE_MAX,
  SITE_ROLE_MAX,
  SITE_SECTION_TITLE_MAX,
  SITE_TAGLINE_MAX,
  SITE_TEXT_MAX_LENGTH,
  SITE_THEME_CONTENT_MAX_LENGTH,
  SITE_TITLE_MAX,
  type SiteBlock,
  type SiteDraft,
} from '@gruenerator/contracts';
import { decodeSiteDraft, setSiteField } from '@gruenerator/contracts/site-ydoc';
import { act, fireEvent, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { blocksOf } from '../draft/testDoc';
import { renderWithDraft } from '../test/renderWithDraft';

import { richTextBinding, textBinding } from './fieldBindings';
import { InlineText } from './InlineText';

function type(el: HTMLElement, text: string) {
  el.textContent = text;
  fireEvent.input(el);
}

const theme = (id: string, title: string) => ({
  id,
  title,
  imageUrl: '',
  content: { type: 'doc' as const, content: [] },
});
const themesPage = (...items: ReturnType<typeof theme>[]): SiteBlock[] => [
  { id: 'hero', type: 'hero' },
  { id: 'th', type: 'themes', items },
  { id: 'about', type: 'about', title: 'Wer ich bin', content: { type: 'doc' } },
];
const titles = (draft: SiteDraft) => {
  const block = blocksOf(draft).find((b) => b.id === 'th');
  return block?.type === 'themes' ? block.items.map((t) => t.title) : [];
};

describe('InlineText', () => {
  it('shows the draft value and writes what is typed back to the draft', () => {
    const { ydoc } = renderWithDraft(<InlineText path="tagline" placeholder="Tagline" />, {
      tagline: 'Alt',
    });
    const field = screen.getByRole('textbox', { name: 'Tagline' });
    expect(field).toHaveTextContent('Alt');
    type(field, 'Neu');
    expect(decodeSiteDraft(ydoc).tagline).toBe('Neu');
  });

  it('keeps a single line and the field limit', () => {
    const { ydoc } = renderWithDraft(<InlineText path="site_title" placeholder="Name" />);
    const field = screen.getByRole('textbox', { name: 'Name' });
    type(field, 'Anna\nMuster');
    expect(decodeSiteDraft(ydoc).site_title).toBe('Anna Muster');
    type(field, 'x'.repeat(SITE_TITLE_MAX + 10));
    expect(decodeSiteDraft(ydoc).site_title).toHaveLength(SITE_TITLE_MAX);
    expect(field.textContent).toHaveLength(SITE_TITLE_MAX);
  });

  it('takes a change from elsewhere only while the field is not focused', () => {
    const { ydoc } = renderWithDraft(<InlineText path="site_title" placeholder="Name" />, {
      site_title: 'Start',
    });
    const field = screen.getByRole('textbox', { name: 'Name' });
    act(() => setSiteField(ydoc, 'site_title', 'Remote'));
    expect(field).toHaveTextContent('Remote');

    field.focus();
    field.textContent = 'Getippt';
    act(() => setSiteField(ydoc, 'site_title', 'Noch einmal remote'));
    expect(field).toHaveTextContent('Getippt');
  });

  it('writes a theme title to the card with that id', () => {
    const { ydoc } = renderWithDraft(
      <InlineText path="blocks.th.items.t2.title" placeholder="Thema" />,
      { blocks: themesPage(theme('t1', 'Eins'), theme('t2', 'Zwei')) }
    );
    const field = screen.getByRole('textbox', { name: 'Thema' });
    expect(field).toHaveTextContent('Zwei');
    type(field, 'Wohnen');
    expect(titles(decodeSiteDraft(ydoc))).toEqual(['Eins', 'Wohnen']);
  });

  it('writes a block title through its block', () => {
    const { ydoc } = renderWithDraft(<InlineText path="blocks.about.title" placeholder="Titel" />, {
      blocks: themesPage(),
    });
    type(screen.getByRole('textbox', { name: 'Titel' }), 'Über mich');
    expect(blocksOf(decodeSiteDraft(ydoc)).find((b) => b.id === 'about')).toMatchObject({
      title: 'Über mich',
    });
  });

  it('trims on blur and leaves the field on Enter', () => {
    const { ydoc } = renderWithDraft(<InlineText path="tagline" placeholder="Tagline" />);
    const field = screen.getByRole('textbox', { name: 'Tagline' });
    field.focus();
    type(field, 'Hallo ');
    fireEvent.keyDown(field, { key: 'Enter' });
    expect(field).not.toHaveFocus();
    expect(decodeSiteDraft(ydoc).tagline).toBe('Hallo');
  });
});

describe('field bindings', () => {
  it('resolves only the paths the page renders as text', () => {
    expect(textBinding('blocks.a.title', 'about')).not.toBeNull();
    expect(textBinding('blocks.a.items.x.text', 'actions')).not.toBeNull();
    expect(textBinding('blocks.a.items.x.link', 'actions')).toBeNull();
    expect(textBinding('blocks.a.title', null)).toBeNull();
    expect(textBinding('sections.about.title', 'about')).toBeNull();
    expect(textBinding('profile_image', null)).toBeNull();
    expect(textBinding('tagline', null)).not.toBeNull();
    expect(richTextBinding('blocks.a.content', 'about')).not.toBeNull();
    expect(richTextBinding('blocks.a.items.t.content', 'themes')).not.toBeNull();
    expect(richTextBinding('blocks.a.items.t.title', 'themes')).toBeNull();
  });

  it('binds every text leaf a card type lists, and only those', () => {
    expect(textBinding('blocks.b1.items.i1.text', 'actions')?.maxLength).toBe(SITE_ACTION_TEXT_MAX);
    expect(textBinding('blocks.b1.items.i1.link', 'actions')).toBeNull();
    expect(textBinding('blocks.b1.items.i1.title', 'themes')?.maxLength).toBe(
      SITE_SECTION_TITLE_MAX
    );
  });

  it('binds the text block: title, lead and body', () => {
    expect(textBinding('blocks.b1.title', 'text')?.maxLength).toBe(SITE_SECTION_TITLE_MAX);
    expect(textBinding('blocks.b1.lead', 'text')?.maxLength).toBe(SITE_LEAD_MAX);
    expect(richTextBinding('blocks.b1.content', 'text')?.maxLength).toBe(SITE_TEXT_MAX_LENGTH);
  });

  it('binds the quote: text, author and role', () => {
    expect(textBinding('blocks.b1.text', 'quote')).toMatchObject({ maxLength: SITE_QUOTE_MAX });
    expect(textBinding('blocks.b1.author', 'quote')).toMatchObject({
      maxLength: SITE_PERSON_NAME_MAX,
    });
    expect(textBinding('blocks.b1.role', 'quote')).toMatchObject({ maxLength: SITE_ROLE_MAX });
  });

  it('binds the callout: title, text and button label, not the link', () => {
    expect(textBinding('blocks.b1.title', 'callout')).toMatchObject({
      maxLength: SITE_SECTION_TITLE_MAX,
    });
    expect(textBinding('blocks.b1.text', 'callout')).toMatchObject({ maxLength: SITE_TAGLINE_MAX });
    expect(textBinding('blocks.b1.buttonLabel', 'callout')).toMatchObject({
      maxLength: SITE_ACTION_TEXT_MAX,
    });
    expect(textBinding('blocks.b1.buttonUrl', 'callout')).toBeNull();
  });

  it('binds the highlights: block title and both texts of a card', () => {
    expect(textBinding('blocks.b1.title', 'highlights')).toMatchObject({
      maxLength: SITE_SECTION_TITLE_MAX,
    });
    expect(textBinding('blocks.b1.items.i1.title', 'highlights')).toMatchObject({
      maxLength: SITE_SECTION_TITLE_MAX,
    });
    expect(textBinding('blocks.b1.items.i1.text', 'highlights')).toMatchObject({
      maxLength: SITE_CARD_TEXT_MAX,
    });
  });

  it('binds the milestones: block title and both texts of a card', () => {
    expect(textBinding('blocks.b1.title', 'milestones')).toMatchObject({
      maxLength: SITE_SECTION_TITLE_MAX,
    });
    expect(textBinding('blocks.b1.items.i1.title', 'milestones')).toMatchObject({
      maxLength: SITE_SECTION_TITLE_MAX,
    });
    expect(textBinding('blocks.b1.items.i1.text', 'milestones')).toMatchObject({
      maxLength: SITE_CARD_TEXT_MAX,
    });
  });

  it('binds the faq: block title, the question inline and the answer as rich text', () => {
    expect(textBinding('blocks.b1.title', 'faq')).toMatchObject({
      maxLength: SITE_SECTION_TITLE_MAX,
    });
    expect(textBinding('blocks.b1.items.i1.title', 'faq')).toMatchObject({
      maxLength: SITE_SECTION_TITLE_MAX,
    });
    expect(richTextBinding('blocks.b1.items.i1.content', 'faq')?.maxLength).toBe(
      SITE_FAQ_ANSWER_MAX_LENGTH
    );
    expect(richTextBinding('blocks.b1.content', 'faq')).toBeNull();
  });

  it('takes the rich-text limit from the block type', () => {
    expect(richTextBinding('blocks.b1.content', 'about')?.maxLength).toBe(SITE_ABOUT_MAX_LENGTH);
    expect(richTextBinding('blocks.b1.items.i1.content', 'themes')?.maxLength).toBe(
      SITE_THEME_CONTENT_MAX_LENGTH
    );
    expect(richTextBinding('blocks.b1.content', 'themes')).toBeNull();
    expect(richTextBinding('blocks.b1.items.i1.content', 'actions')).toBeNull();
    expect(richTextBinding('blocks.b1.content', null)).toBeNull();
  });

  it('binds the hero claim to its own fragment with the claim schema', () => {
    expect(richTextBinding('blocks.b1.claim', 'hero')).toMatchObject({
      maxLength: SITE_CLAIM_MAX,
      schema: 'claim',
    });
    expect(richTextBinding('blocks.b1.content', 'about')?.schema).toBe('richText');
    expect(richTextBinding('blocks.b1.claim', 'about')).toBeNull();
  });
});
