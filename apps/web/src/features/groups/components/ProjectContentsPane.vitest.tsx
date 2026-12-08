import { type GroupFeedItem } from '@gruenerator/shared/groups';
import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { axe, renderWithProviders } from '../../../test-utils';

import { ProjectContentsPane } from './ProjectContentsPane';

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

describe('ProjectContentsPane', () => {
  it('lists the items, calls a slide deck Präsentation, and filters by kind', async () => {
    const { user, container } = renderWithProviders(
      <ProjectContentsPane
        label="Office"
        emptyText="leer"
        action={<button type="button">Neu</button>}
        items={[
          item('1', 'doc'),
          item('2', 'sharepic', { format: 'slide-16-9' }),
          item('3', 'pdf'),
        ]}
      />
    );
    expect(screen.getByRole('list', { name: 'Office' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Neu' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Präsentationen 1' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Sharepics/ })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Titel 3/ })).toHaveAttribute('href', '/office/3');

    await user.click(screen.getByRole('button', { name: 'PDFs 1' }));
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
    expect(screen.getByText('Titel 3')).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });

  it('shows the hint and the create action when the tab is empty', () => {
    renderWithProviders(
      <ProjectContentsPane
        label="Studio"
        emptyText="Hier gestalten alle gemeinsam."
        action={<button type="button">Neu</button>}
        items={[]}
      />
    );
    expect(screen.getByText('Hier gestalten alle gemeinsam.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Neu' })).toBeInTheDocument();
  });

  it('links a video project to the editor', () => {
    renderWithProviders(
      <ProjectContentsPane
        label="Studio"
        emptyText="leer"
        items={[item('v', 'video', { slug: 'reel-Ab3xK9' })]}
      />
    );
    expect(screen.getByRole('link', { name: /Titel v/ })).toHaveAttribute(
      'href',
      '/studio/videoeditor/reel-Ab3xK9'
    );
  });

  it('previews a doc by its heading and a board by its columns', () => {
    renderWithProviders(
      <ProjectContentsPane
        label="Office"
        emptyText="leer"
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
