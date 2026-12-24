import { type GroupFeedItem } from '@gruenerator/shared/groups';
import { screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { axe, renderWithProviders } from '../../../../../test-utils';
import { WidgetPlacementContext } from '../../ProjectCardHeader';

import { ProjectTimeline } from './ProjectTimeline';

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

const full = (item: GroupFeedItem, onCollapse?: () => void) => (
  <div>
    VOLLE KARTE {item.title}
    {onCollapse && (
      <button type="button" onClick={onCollapse}>
        Einklappen
      </button>
    )}
  </div>
);

describe('ProjectTimeline', () => {
  it('marks new entries, opens a post in place and a content item on its page', async () => {
    const onReadAll = vi.fn();
    const { user, container } = renderWithProviders(
      <ProjectTimeline
        items={[post, doc]}
        newKeys={new Set([post.key])}
        onReadAll={onReadAll}
        onSummarize={null}
        renderPost={full}
      />
    );
    expect(screen.getByText('1 neu')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /„Pressemitteilung“ geteilt von/ })).toHaveAttribute(
      'href',
      '/office/d1'
    );
    await user.click(screen.getByRole('button', { name: /Neuer Beitrag von/ }));
    expect(screen.getByText('VOLLE KARTE Entwurf Haushaltsrede')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Einklappen' }));
    expect(screen.queryByText(/VOLLE KARTE/)).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Alles gelesen' }));
    expect(onReadAll).toHaveBeenCalledOnce();
    expect(screen.queryByRole('button', { name: 'Ältere anzeigen' })).not.toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();

    // The title opens everything in a dialog.
    await user.click(screen.getByRole('button', { name: 'Aktivität' }));
    const dialog = await screen.findByRole('dialog', { name: 'Aktivität' });
    expect(
      within(dialog).getByRole('link', { name: /„Pressemitteilung“ geteilt von/ })
    ).toBeVisible();
  });

  it('on a phone: a section whose rows open the item, a post already unfolded', async () => {
    const { user, container } = renderWithProviders(
      <WidgetPlacementContext value="list">
        <ProjectTimeline
          items={[post, doc]}
          newKeys={new Set([post.key])}
          onReadAll={null}
          onSummarize={null}
          renderPost={full}
        />
      </WidgetPlacementContext>
    );
    expect(screen.getByText(/neu · Neuer Beitrag von Lea Müller/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Pressemitteilung/ })).toHaveAttribute(
      'href',
      '/office/d1'
    );
    expect(await axe(container)).toHaveNoViolations();
    await user.click(screen.getByRole('button', { name: /Entwurf Haushaltsrede/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Aktivität' });
    expect(within(dialog).getByText('VOLLE KARTE Entwurf Haushaltsrede')).toBeInTheDocument();
  });
});
