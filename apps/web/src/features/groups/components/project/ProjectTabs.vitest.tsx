import { type GroupFeedItem } from '@gruenerator/shared/groups';
import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { axe, renderWithProviders } from '../../../../test-utils';

import { ProjectNewCard } from './overview/ProjectNewCard';
import { PROJECT_TABPANEL_ID, ProjectTabs } from './ProjectTabs';
import { newSinceVisit } from './projectView';

describe('ProjectTabs', () => {
  it('moves between tabs with the arrow keys and marks new content', async () => {
    const onSelect = vi.fn();
    const { user, container } = renderWithProviders(
      <>
        <ProjectTabs
          tabs={['uebersicht', 'chats', 'austausch']}
          active="uebersicht"
          onSelect={onSelect}
          newCounts={{ austausch: 2 }}
        />
        <div role="tabpanel" id={PROJECT_TABPANEL_ID} aria-labelledby="projekt-reiter-uebersicht">
          Inhalt
        </div>
      </>
    );
    expect(screen.getByRole('tab', { name: /Austausch, 2 neu/ })).toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: 'Übersicht' }));
    await user.keyboard('{ArrowLeft}');
    expect(onSelect).toHaveBeenLastCalledWith('austausch');
    expect(await axe(container)).toHaveNoViolations();
  });
});

const post: GroupFeedItem = {
  key: 'group_post:p1',
  id: 'p1',
  contentType: 'group_post',
  kind: 'post',
  title: 'Entwurf Haushaltsrede',
  excerpt: null,
  thumbnailUrl: null,
  slug: null,
  sharedByName: 'Lea Müller',
  sharedById: 'u2',
  sharedAt: '2026-12-08T09:00:00Z',
  share: null,
  projectWrite: null,
  post: { body: 'Bitte lesen', files: [], authorId: 'u2', editedAt: null },
} as GroupFeedItem;

describe('ProjectNewCard', () => {
  it('rows jump into their tab and “Alles gelesen” calls back', async () => {
    const onGo = vi.fn();
    const onReadAll = vi.fn();
    const { user, container } = renderWithProviders(
      <ProjectNewCard
        label="Neu seit Montag"
        lastSeenAt="2026-12-07T18:40:00Z"
        news={newSinceVisit([post], '2026-12-07T18:40:00Z', 'me')}
        read={false}
        canGo={() => true}
        onGo={onGo}
        onReadAll={onReadAll}
        onSummarize={vi.fn()}
      />
    );
    expect(screen.getByRole('heading', { name: 'Neu seit Montag' })).toBeInTheDocument();
    expect(screen.getByText('1 Beitrag')).toBeInTheDocument();
    // Ein einzelner Eintrag braucht keine Zusammenfassung.
    expect(screen.queryByRole('button', { name: 'Zusammenfassen' })).not.toBeInTheDocument();
    await user.click(
      screen.getByRole('button', { name: /Lea Müller schreibt Entwurf Haushaltsrede/ })
    );
    expect(onGo).toHaveBeenCalledWith('austausch');
    await user.click(screen.getByRole('button', { name: 'Alles gelesen' }));
    expect(onReadAll).toHaveBeenCalledOnce();
    expect(await axe(container)).toHaveNoViolations();
  });
});
