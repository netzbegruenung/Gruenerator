import { type GroupFeedItem } from '@gruenerator/shared/groups';
import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { axe, renderWithProviders } from '../../../test-utils';

import { KnowledgeRow } from './KnowledgeRow';
import { type ShareActions } from './shareActions';

const make = (over: Partial<GroupFeedItem> & { id: string; title: string }): GroupFeedItem => ({
  key: `documents:${over.id}`,
  contentType: 'documents',
  kind: 'document',
  excerpt: null,
  thumbnailUrl: null,
  slug: null,
  sharedByName: null,
  sharedById: null,
  sharedAt: null,
  share: {
    shareId: `s-${over.id}`,
    note: null,
    pinnedAt: null,
    pinnedByName: null,
    commentCount: 0,
    reactions: [],
  },
  projectWrite: null,
  post: null,
  ...over,
});

const actions = (over: Partial<ShareActions> = {}): ShareActions => ({
  canManage: () => true,
  canRemove: () => true,
  onSetWrite: vi.fn(),
  onRemove: vi.fn(),
  ...over,
});

const file = make({ id: 'd1', title: 'Foerderbescheid.pdf' });

const row = (
  item: GroupFeedItem,
  a: ShareActions | null,
  onDiscuss: ((i: GroupFeedItem) => void) | null = null
) => (
  <ul>
    <KnowledgeRow item={item} onUseTemplate={vi.fn()} actions={a} onDiscuss={onDiscuss} />
  </ul>
);

describe('KnowledgeRow', () => {
  it('links to the target and offers remove and discuss through an accessible row menu', async () => {
    const onRemove = vi.fn();
    const onDiscuss = vi.fn();
    const { user, container } = renderWithProviders(row(file, actions({ onRemove }), onDiscuss));
    expect(screen.getByRole('link', { name: /Foerderbescheid\.pdf/ })).toBeInTheDocument();
    await user.click(
      screen.getByRole('button', { name: 'Weitere Aktionen für Foerderbescheid.pdf' })
    );
    await user.click(await screen.findByRole('menuitem', { name: 'Im Austausch besprechen' }));
    expect(onDiscuss).toHaveBeenCalledWith(file);

    await user.click(
      screen.getByRole('button', { name: 'Weitere Aktionen für Foerderbescheid.pdf' })
    );
    await user.click(await screen.findByRole('menuitem', { name: 'Aus dem Projekt entfernen' }));
    expect(onRemove).toHaveBeenCalledWith(file);
    expect(await axe(container)).toHaveNoViolations();
  });

  it('shows the members’ role on documents and lets the manager change it', async () => {
    const doc = make({
      id: 'c1',
      title: 'Antrag Radweg',
      kind: 'doc',
      contentType: 'collaborative_documents',
      projectWrite: false,
    });
    const onSetWrite = vi.fn();
    const { user } = renderWithProviders(row(doc, actions({ onSetWrite, canRemove: () => false })));
    expect(screen.getByText('Doc · Nur lesen')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Weitere Aktionen für Antrag Radweg' }));
    expect(await screen.findByRole('menuitemradio', { name: 'Nur lesen' })).toHaveAttribute(
      'aria-checked',
      'true'
    );
    await user.click(screen.getByRole('menuitemradio', { name: 'Bearbeiten' }));
    expect(onSetWrite).toHaveBeenCalledWith(doc, true);
  });

  it('labels an item outside the search scope', () => {
    renderWithProviders(row(make({ id: 'b', title: 'Lädt', searchState: 'indexing' }), null));
    expect(screen.getByText('Wird eingelesen')).toBeInTheDocument();
  });

  it('offers no role choice to someone who may not manage the item', () => {
    const doc = make({
      id: 'c2',
      title: 'Fremdes Doc',
      kind: 'doc',
      contentType: 'collaborative_documents',
      projectWrite: true,
    });
    renderWithProviders(row(doc, actions({ canManage: () => false, canRemove: () => false })));
    expect(screen.getByText('Doc · Bearbeiten')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Weitere Aktionen/ })).not.toBeInTheDocument();
  });
});
