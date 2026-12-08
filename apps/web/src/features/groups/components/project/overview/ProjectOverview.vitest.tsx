import { type GroupFeedItem } from '@gruenerator/shared/groups';
import { screen } from '@testing-library/react';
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

function overview(layout: 'karten' | 'zeitleiste', onGo = vi.fn()) {
  return renderWithProviders(
    <ProjectOverview
      layout={layout}
      composer={<p>COMPOSER</p>}
      items={[post, doc]}
      canGo={() => true}
      onGo={onGo}
      widgets={(l) => <p>WIDGETS {l}</p>}
      newCard={<p>NEU SEIT</p>}
      renderCard={(item) => full(item)}
      timeline={<p>ZEITLEISTE</p>}
    />
  );
}

describe('ProjectOverview', () => {
  it('Karten: recent items as full cards, widgets as a column, “Alle ansehen” leads to Austausch', async () => {
    const onGo = vi.fn();
    const { user } = overview('karten', onGo);
    expect(screen.getByText('NEU SEIT')).toBeInTheDocument();
    expect(screen.getByText('VOLLE KARTE Entwurf Haushaltsrede')).toBeInTheDocument();
    expect(screen.getByText('VOLLE KARTE Pressemitteilung')).toBeInTheDocument();
    expect(screen.getByText('WIDGETS column')).toBeInTheDocument();
    expect(screen.queryByText('ZEITLEISTE')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Alle ansehen' }));
    expect(onGo).toHaveBeenCalledWith('austausch');
  });

  it('Zeitleiste: composer, timeline, then the widget grid — in that reading order', () => {
    const { container } = overview('zeitleiste');
    const text = container.textContent ?? '';
    expect(text.indexOf('COMPOSER')).toBeLessThan(text.indexOf('ZEITLEISTE'));
    expect(text.indexOf('ZEITLEISTE')).toBeLessThan(text.indexOf('WIDGETS grid'));
    expect(screen.queryByText('NEU SEIT')).not.toBeInTheDocument();
    expect(screen.queryByText(/VOLLE KARTE/)).not.toBeInTheDocument();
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
    expect(screen.getByRole('link', { name: /hat „Pressemitteilung“ geteilt/ })).toHaveAttribute(
      'href',
      '/office/d1'
    );
    await user.click(screen.getByRole('button', { name: /hat einen Beitrag geschrieben/ }));
    expect(screen.getByText('VOLLE KARTE Entwurf Haushaltsrede')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Einklappen' }));
    expect(screen.queryByText(/VOLLE KARTE/)).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Alles gelesen' }));
    expect(onReadAll).toHaveBeenCalledOnce();
    expect(await axe(container)).toHaveNoViolations();
  });
});
