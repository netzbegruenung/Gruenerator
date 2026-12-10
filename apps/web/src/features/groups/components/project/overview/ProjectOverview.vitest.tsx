import { type GroupFeedItem } from '@gruenerator/shared/groups';
import { screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { axe, renderWithProviders } from '../../../../../test-utils';

import { ProjectOverview } from './ProjectOverview';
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

describe('ProjectOverview', () => {
  it('puts composer, pinned items and the main widgets left, the sidebar right', () => {
    const pinnedDoc = {
      ...doc,
      share: { ...post.share!, shareId: 's2', pinnedAt: '2026-12-08T10:00:00Z' },
    } as GroupFeedItem;
    const { container } = renderWithProviders(
      <ProjectOverview
        composer={<p>COMPOSER</p>}
        newCard={null}
        items={[post, pinnedDoc]}
        main={<p>HAUPT</p>}
        side={<p>SEITE</p>}
      />
    );
    const text = container.textContent ?? '';
    expect(text.indexOf('COMPOSER')).toBeLessThan(text.indexOf('Angeheftet'));
    expect(text.indexOf('Angeheftet')).toBeLessThan(text.indexOf('HAUPT'));
    expect(text.indexOf('HAUPT')).toBeLessThan(text.indexOf('SEITE'));
    expect(screen.getByText('Pressemitteilung')).toBeInTheDocument();
  });
});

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
});
