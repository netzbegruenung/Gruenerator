import { type GroupFeedItem } from '@gruenerator/shared/groups';
import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { axe, renderWithProviders } from '../../../../../test-utils';
import { WidgetPlacementContext } from '../../ProjectCardHeader';

import { type ProjectWidgetData } from './ProjectWidget';
import { WorkplaceCard } from './WorkplaceCard';

vi.mock('../ProjectContext', () => ({ useProject: () => ({ canShare: false, isSystem: false }) }));

const items = Array.from({ length: 9 }, (_, i) => ({
  key: `d${i}`,
  id: `${i}`,
  contentType: 'collaborative_documents',
  kind: 'doc',
  title: `Titel ${i}`,
  slug: null,
  sharedByName: 'Lea Müller',
  sharedAt: null,
})) as unknown as GroupFeedItem[];

const setup = (count: number) =>
  renderWithProviders(
    <WidgetPlacementContext value="side">
      <WorkplaceCard
        data={{ items: items.slice(0, count) } as unknown as ProjectWidgetData}
        onOpen={() => undefined}
      />
    </WidgetPlacementContext>
  );

describe('WorkplaceCard', () => {
  it('shows one row and unfolds more on demand', async () => {
    const { user, container } = setup(9);
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    await user.click(screen.getByRole('button', { name: 'Mehr anzeigen' }));
    expect(screen.getAllByRole('listitem')).toHaveLength(6);
    const less = screen.getByRole('button', { name: 'Weniger anzeigen' });
    expect(less).toHaveAttribute('aria-expanded', 'true');
    expect(await axe(container)).toHaveNoViolations();
    await user.click(less);
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
  });

  it('has nothing to unfold when everything fits in one row', () => {
    setup(2);
    expect(screen.queryByRole('button', { name: 'Mehr anzeigen' })).toBeNull();
  });
});
