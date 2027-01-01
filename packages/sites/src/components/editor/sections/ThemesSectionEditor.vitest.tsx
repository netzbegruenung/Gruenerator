import { type SiteDraft } from '@gruenerator/contracts';
import { decodeSiteDraft } from '@gruenerator/contracts/site-ydoc';
import { act, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { blocksOf } from '../../../draft/testDoc';
import { useEditorStore } from '../../../stores/editorStore';
import { renderWithDraft } from '../../../test/renderWithDraft';

import { ThemesSectionEditor } from './ThemesSectionEditor';

vi.mock('../common/ImageUpload', () => ({ ImageUpload: () => null }));
vi.mock('../common/RichTextEditorLazy', () => ({ RichTextEditor: () => null }));

const card = (title: string) => ({
  id: `id-${title}`,
  title,
  imageUrl: '',
  content: { type: 'doc' as const, content: [{ type: 'paragraph' as const }] },
});

const page = (...items: ReturnType<typeof card>[]) => ({
  blocks: [
    { id: 'hero', type: 'hero' as const },
    { id: 'th', type: 'themes' as const, items },
  ],
});
const cards = (draft: SiteDraft) => {
  const block = blocksOf(draft).find((b) => b.id === 'th');
  return block?.type === 'themes' ? block.items : [];
};

describe('ThemesSectionEditor', () => {
  afterEach(() =>
    useEditorStore.setState({
      selection: null,
      focusedField: null,
      highlightedElement: null,
      elementPanel: null,
    })
  );

  it('shows one card at a time, the first to begin with', async () => {
    const { user } = renderWithDraft(
      <ThemesSectionEditor blockId="th" />,
      page(card('Klima'), card('Verkehr'))
    );
    expect(screen.getByLabelText('Titel')).toHaveValue('Klima');
    await user.click(screen.getByRole('button', { name: 'Verkehr' }));
    expect(screen.getByLabelText('Titel')).toHaveValue('Verkehr');
    expect(screen.getByRole('button', { name: 'Klima' })).toHaveAttribute('aria-expanded', 'false');
  });

  it('opens a new card', async () => {
    const { user } = renderWithDraft(<ThemesSectionEditor blockId="th" />, page(card('Klima')));
    await user.click(screen.getByRole('button', { name: 'Thema hinzufügen' }));
    expect(screen.getByLabelText('Titel')).not.toHaveValue('Klima');
  });

  it('opens the card a publish issue asks for and focuses its field', () => {
    renderWithDraft(<ThemesSectionEditor blockId="th" />, page(card('Klima'), card('Verkehr')));
    act(() => useEditorStore.getState().focusPath('th', 'blocks.th.items.id-Verkehr.title'));
    expect(screen.getByLabelText('Titel')).toHaveValue('Verkehr');
    expect(screen.getByLabelText('Titel')).toHaveFocus();
  });

  it('"Nach unten" on the first card swaps the order in the doc', async () => {
    const { user, ydoc } = renderWithDraft(
      <ThemesSectionEditor blockId="th" />,
      page(card('Klima'), card('Verkehr'))
    );
    await user.click(screen.getByRole('button', { name: 'Mehr zu: Klima' }));
    await user.click(screen.getByRole('menuitem', { name: 'Nach unten' }));
    expect(cards(decodeSiteDraft(ydoc)).map((t) => t.title)).toEqual(['Verkehr', 'Klima']);
  });

  it('disables "Nach oben" on the first card and "Nach unten" on the last', async () => {
    const { user } = renderWithDraft(
      <ThemesSectionEditor blockId="th" />,
      page(card('Klima'), card('Verkehr'))
    );
    const off = (name: string) =>
      expect(screen.getByRole('menuitem', { name })).toHaveAttribute('aria-disabled', 'true');
    await user.click(screen.getByRole('button', { name: 'Mehr zu: Klima' }));
    off('Nach oben');
    expect(screen.getByRole('menuitem', { name: 'Nach unten' })).not.toHaveAttribute(
      'aria-disabled'
    );
    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('button', { name: 'Mehr zu: Verkehr' }));
    off('Nach unten');
  });

  it('typing a title writes it to the card', async () => {
    const { user, ydoc } = renderWithDraft(<ThemesSectionEditor blockId="th" />, page(card('')));
    await user.type(screen.getByLabelText('Titel'), 'Wohnen');
    expect(cards(decodeSiteDraft(ydoc))[0]?.title).toBe('Wohnen');
  });

  it('add is disabled at six cards', async () => {
    const six = ['a', 'b', 'c', 'd', 'e', 'f'].map(card);
    renderWithDraft(<ThemesSectionEditor blockId="th" />, page(...six));
    expect(screen.getByRole('button', { name: /Thema hinzufügen/ })).toBeDisabled();
    expect(screen.getByText('Höchstens 6')).toBeInTheDocument();
  });

  it('adds a card below six', async () => {
    const { user, ydoc } = renderWithDraft(<ThemesSectionEditor blockId="th" />, page(card('a')));
    await user.click(screen.getByRole('button', { name: /Thema hinzufügen/ }));
    expect(cards(decodeSiteDraft(ydoc))).toHaveLength(2);
  });
});
