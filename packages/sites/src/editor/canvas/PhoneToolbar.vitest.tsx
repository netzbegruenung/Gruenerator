import { type SiteBlock } from '@gruenerator/contracts';
import { decodeSiteDraft } from '@gruenerator/contracts/site-ydoc';
import { screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';

vi.mock('../../SitesContext', () => ({
  useAuth: () => ({ user: { id: 'u1', locale: 'de-DE' } }),
}));

import { blocksOf } from '../../draft/testDoc';
import { useEditorStore } from '../../stores/editorStore';
import { renderWithDraft } from '../../test/renderWithDraft';

import { PhoneToolbar } from './PhoneToolbar';

const EMPTY = { type: 'doc' as const, content: [] };
const BLOCKS: SiteBlock[] = [
  { id: 'hero', type: 'hero' },
  { id: 'about', type: 'about', title: 'Wer ich bin', content: EMPTY },
  { id: 'th', type: 'themes', items: [{ id: 't1', title: 'A', imageUrl: '', content: EMPTY }] },
];

function Harness() {
  const selection = useEditorStore((s) => s.selection);
  return selection ? <PhoneToolbar selection={selection} /> : null;
}
const renderFor = (blockId: string) => {
  useEditorStore.setState({ selection: { blockId, itemId: null, path: null } });
  return renderWithDraft(<Harness />, { blocks: BLOCKS });
};
const toolNames = () =>
  within(screen.getByRole('toolbar'))
    .getAllByRole('button')
    .map((button) => button.textContent);

describe('PhoneToolbar', () => {
  afterEach(() =>
    useEditorStore.setState({ selection: null, elementPanel: null, sidebarTab: null })
  );

  it('names its tools and moves the block', async () => {
    const { user, ydoc, container } = renderFor('about');
    expect(toolNames()).toEqual(['Bearbeiten', 'Hoch', 'Runter', 'Mehr', 'Fertig']);
    expect(screen.getByRole('button', { name: 'Hoch' })).toBeDisabled();
    expect(await axe(container)).toHaveNoViolations();
    await user.click(screen.getByRole('button', { name: 'Runter' }));
    expect(blocksOf(decodeSiteDraft(ydoc)).map((block) => block.id)).toEqual([
      'hero',
      'th',
      'about',
    ]);
  });

  it('keeps the rest behind „Mehr“, without what the bar already shows', async () => {
    const { user, ydoc } = renderFor('about');
    await user.click(screen.getByRole('button', { name: 'Mehr' }));
    const items = await screen.findAllByRole('menuitem');
    expect(items.map((item) => item.textContent)).toEqual([
      'Duplizieren',
      'Ausblenden',
      'Baustein löschen',
    ]);
    await user.click(screen.getByRole('menuitem', { name: 'Ausblenden' }));
    expect(blocksOf(decodeSiteDraft(ydoc))[1]?.hidden).toBe(true);
  });

  it('does not offer to move the head', () => {
    renderFor('hero');
    expect(toolNames()).toEqual(['Bearbeiten', 'Mehr', 'Fertig']);
  });

  it('steps aside while a form is open, and „Fertig“ lets the block go', async () => {
    const { user } = renderFor('about');
    await user.click(screen.getByRole('button', { name: 'Bearbeiten' }));
    expect(useEditorStore.getState().elementPanel).toBe('details');
    expect(screen.queryByRole('toolbar')).toBeNull();
    useEditorStore.setState({ elementPanel: null });
    await user.click(await screen.findByRole('button', { name: 'Fertig' }));
    expect(useEditorStore.getState().selection).toBeNull();
  });
});
