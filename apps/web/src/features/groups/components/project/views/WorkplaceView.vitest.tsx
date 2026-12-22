import { type GroupFeedItem } from '@gruenerator/shared/groups';
import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { axe, renderWithProviders } from '../../../../../test-utils';

import { WorkplaceView } from './WorkplaceView';

const item = (id: string, kind: GroupFeedItem['kind'], over: Partial<GroupFeedItem> = {}) =>
  ({
    key: `collaborative_documents:${id}`,
    id,
    contentType: 'collaborative_documents',
    kind,
    title: `Titel ${id}`,
    excerpt: null,
    thumbnailUrl: null,
    slug: null,
    sharedByName: 'Lea Müller',
    sharedById: 'u2',
    sharedAt: null,
    share: null,
    projectWrite: true,
    post: null,
    ...over,
  }) as GroupFeedItem;

const noop = () => undefined;

describe('WorkplaceView', () => {
  it('shows documents and media together, without context files, and filters', async () => {
    const onFilter = vi.fn();
    const items = [
      item('1', 'doc'),
      item('2', 'sharepic', { format: 'portrait' } as Partial<GroupFeedItem>),
      item('3', 'notebook'),
    ];
    const { user, container, rerender } = renderWithProviders(
      <WorkplaceView
        items={items}
        filter="alle"
        onFilter={onFilter}
        action={<button type="button">Hinzufügen</button>}
      />
    );
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    expect(screen.getByRole('link', { name: /Titel 1/ })).toHaveAttribute('href', '/office/1');
    expect(screen.getByRole('button', { name: 'Hinzufügen' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Alle' })).toHaveAttribute('aria-pressed', 'true');
    await user.click(screen.getByRole('button', { name: 'Medien' }));
    expect(onFilter).toHaveBeenCalledWith('medien');
    rerender(<WorkplaceView items={items} filter="medien" onFilter={onFilter} action={null} />);
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
    expect(screen.getByText('Titel 2')).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });

  it('says so when a filter has nothing to show', () => {
    renderWithProviders(
      <WorkplaceView items={[item('1', 'doc')]} filter="medien" onFilter={noop} action={null} />
    );
    expect(screen.getByText('Noch keine Sharepics oder Videos im Projekt.')).toBeInTheDocument();
  });

  it('links a video project to the editor', () => {
    renderWithProviders(
      <WorkplaceView
        items={[item('v', 'video', { slug: 'reel-Ab3xK9' })]}
        filter="alle"
        onFilter={noop}
        action={null}
      />
    );
    expect(screen.getByRole('link', { name: /Titel v/ })).toHaveAttribute(
      'href',
      '/studio/videoeditor/reel-Ab3xK9'
    );
  });

  it('previews a doc by its heading and a board by its columns', () => {
    renderWithProviders(
      <WorkplaceView
        filter="alle"
        onFilter={noop}
        action={null}
        items={[
          item('d', 'doc', { previewContent: '<h1>Radweg jetzt</h1><p>Wir fordern mehr.</p>' }),
          item('b', 'board', {
            boardPreview: {
              boardType: 'kanban',
              preview: { columns: [{ name: 'Zu erledigen', count: 3 }], notes: [] },
            },
          }),
        ]}
      />
    );
    expect(screen.getByText('Radweg jetzt')).toBeInTheDocument();
    expect(screen.getByText('Wir fordern mehr.')).toBeInTheDocument();
    expect(screen.getByText(/Zu erledigen/i)).toBeInTheDocument();
  });
});
