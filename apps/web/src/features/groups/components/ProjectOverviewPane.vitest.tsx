import { type GroupFeedItem } from '@gruenerator/shared/groups';
import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { axe, renderWithProviders } from '../../../test-utils';

import { ProjectOverviewPane } from './ProjectOverviewPane';

const base = {
  excerpt: null,
  thumbnailUrl: null,
  slug: null,
  sharedByName: 'Lea Müller',
  sharedById: 'u2',
  projectWrite: null,
};

const post = {
  ...base,
  key: 'group_post:p1',
  id: 'p1',
  contentType: 'group_post',
  kind: 'post',
  title: 'Entwurf Haushaltsrede',
  sharedAt: '2026-12-08T09:00:00Z',
  share: {
    shareId: 's1',
    note: null,
    pinnedAt: null,
    pinnedByName: null,
    commentCount: 0,
    reactions: [],
  },
  post: { body: 'Bitte lesen', files: [], authorId: 'u2', editedAt: null },
} as GroupFeedItem;

const doc = {
  ...base,
  key: 'doc:d1',
  id: 'd1',
  contentType: 'collaborative_documents',
  kind: 'doc',
  title: 'Pressemitteilung',
  sharedAt: '2026-12-07T09:00:00Z',
  share: null,
  post: null,
} as GroupFeedItem;

describe('ProjectOverviewPane', () => {
  it('opens a recent item itself; the tab name leads to its tab', async () => {
    const onGo = vi.fn();
    const onOpenPost = vi.fn();
    const { user, container } = renderWithProviders(
      <ProjectOverviewPane
        composer={null}
        newCard={null}
        items={[post, doc]}
        canGo={() => true}
        onGo={onGo}
        onOpenPost={onOpenPost}
      />
    );

    expect(screen.getByRole('link', { name: /Pressemitteilung/ })).toHaveAttribute(
      'href',
      '/office/d1'
    );
    await user.click(screen.getByRole('button', { name: /Entwurf Haushaltsrede/ }));
    expect(onOpenPost).toHaveBeenCalledWith('s1');

    await user.click(screen.getByRole('button', { name: 'Inhalte' }));
    expect(onGo).toHaveBeenCalledWith('inhalte');
    expect(await axe(container)).toHaveNoViolations();
  });
});
