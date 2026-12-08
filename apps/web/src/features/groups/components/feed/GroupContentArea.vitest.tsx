import { createApiClient, setGlobalApiClient } from '@gruenerator/shared/api';
import { type GroupFeedItem } from '@gruenerator/shared/groups';
import { screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { server } from '../../../../test/msw-server';
import { axe, renderWithProviders } from '../../../../test-utils';

import { GroupContentArea } from './GroupContentArea';

beforeAll(() => {
  setGlobalApiClient(createApiClient({ baseURL: 'http://localhost/api', authMode: 'cookie' }));
  server.use(
    http.get('http://localhost/api/auth/groups/g1/shares/:shareId/comments', () =>
      HttpResponse.json({ success: true, comments: [] })
    )
  );
});

const meta = (shareId: string, note: string | null = null) => ({
  shareId,
  note,
  pinnedAt: null,
  pinnedByName: null,
  commentCount: 0,
  reactions: [],
});

const item = (id: string, title: string, note: string | null): GroupFeedItem => ({
  key: `documents:${id}`,
  id,
  contentType: 'documents',
  kind: 'document',
  title,
  excerpt: null,
  thumbnailUrl: null,
  slug: null,
  sharedByName: 'Aileen Lorenz',
  sharedById: 'u2',
  sharedAt: '2026-11-10T10:00:00Z',
  share: meta(`s-${id}`, note),
  projectWrite: null,
  post: null,
});

const items = [item('d1', 'Ohne Notiz', null), item('d2', 'Mit Notiz', 'Bitte lesen.')];

type Props = Partial<React.ComponentProps<typeof GroupContentArea>>;

function element(props: Props = {}) {
  return (
    <GroupContentArea
      groupId="g1"
      groupName="Team"
      items={items}
      isLoading={false}
      isAdmin
      hasAustausch
      view="austausch"
      tabBar={<p>REITER</p>}
      pane={<p>ÜBERSICHT</p>}
      onOpenAustausch={() => {}}
      isSystem={false}
      currentUserId="me"
      currentUserName="Moritz"
      members={[]}
      onPickExisting={() => {}}
      actions={null}
      onUseTemplate={() => {}}
      cloningId={null}
      sidebar={({ onDiscuss }) => (
        <div>
          <p>SEITENSPALTE</p>
          {onDiscuss && (
            <button type="button" onClick={() => onDiscuss(items[0]!)}>
              besprechen
            </button>
          )}
        </div>
      )}
      {...props}
    />
  );
}

function render(props: Props = {}, route = '/') {
  return renderWithProviders(element(props), { route });
}

describe('GroupContentArea', () => {
  it('Austausch tab: posts at full width, new post behind the plus', async () => {
    const { user, container } = render();
    expect(screen.getByText('REITER')).toBeInTheDocument();
    expect(screen.queryByText('ÜBERSICHT')).not.toBeInTheDocument();
    // Die Seitenleiste steht nur in der Übersicht.
    expect(screen.queryByText('SEITENSPALTE')).not.toBeInTheDocument();
    expect(screen.getByRole('tabpanel')).toContainElement(
      screen.getByRole('heading', { name: 'Austausch' })
    );
    // Posts stand expanded; a share without a note stays in the lists (Dateien, Notebooks).
    expect(screen.getByText('Bitte lesen.')).toBeInTheDocument();
    expect(screen.queryByText('Ohne Notiz')).not.toBeInTheDocument();
    // No search field and no post box until someone asks for them.
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();
    expect(screen.queryByText(/Schreib etwas an das Projekt/)).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Neuer Beitrag' }));
    expect(screen.getByText(/Schreib etwas an das Projekt/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Einklappen' }));
    expect(screen.queryByText('Bitte lesen.')).not.toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });

  it('the project menu’s search signal opens a focused search field', async () => {
    const { user, rerender } = render();
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();
    rerender(
      <GroupContentArea
        groupId="g1"
        groupName="Team"
        items={items}
        isLoading={false}
        isAdmin
        hasAustausch
        view="austausch"
        tabBar={<p>REITER</p>}
        pane={<p>ÜBERSICHT</p>}
        onOpenAustausch={() => {}}
        isSystem={false}
        currentUserId="me"
        currentUserName="Moritz"
        members={[]}
        onPickExisting={() => {}}
        actions={null}
        onUseTemplate={() => {}}
        cloningId={null}
        sidebar={() => <p>SEITENSPALTE</p>}
        searchSignal={1}
      />
    );
    const box = await screen.findByRole('searchbox', { name: 'Im Austausch suchen' });
    expect(box).toHaveFocus();
    await user.click(screen.getByRole('button', { name: 'Suche schließen' }));
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();
  });

  it('“Im Austausch besprechen” brings the shared item into Austausch and opens the tab', async () => {
    const onOpenAustausch = vi.fn();
    // Die Seitenleiste steht nur in der Übersicht; der Wechsel kommt vom Elternteil.
    const { user, rerender } = render({ onOpenAustausch, view: 'uebersicht' });
    await user.click(screen.getByRole('button', { name: 'besprechen' }));
    expect(onOpenAustausch).toHaveBeenCalledOnce();
    rerender(element({ onOpenAustausch, view: 'austausch' }));
    expect(await screen.findByText('Ohne Notiz')).toBeInTheDocument();
  });

  it('other tabs show their pane instead of the Austausch', () => {
    render({ view: 'uebersicht' });
    expect(screen.getByText('ÜBERSICHT')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Austausch' })).not.toBeInTheDocument();
  });

  it('Infos tab (narrow): the sidebar moves into the panel and renders once', () => {
    render({ view: 'infos' });
    expect(screen.getByRole('tabpanel')).toContainElement(screen.getByText('SEITENSPALTE'));
    expect(screen.getAllByText('SEITENSPALTE')).toHaveLength(1);
  });

  it('deep link ?beitrag=<shareId> shows that item, even without a note', () => {
    render({}, '/projekte/g1?beitrag=s-d1');
    expect(screen.getByText('Ohne Notiz')).toBeInTheDocument();
  });

  it('only you in the project: no Austausch, even when asked for', () => {
    render({ hasAustausch: false });
    expect(screen.getByText('ÜBERSICHT')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Austausch' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'besprechen' })).not.toBeInTheDocument();
  });

  it('system project: Austausch without a post button when sharing is not allowed', () => {
    render({ isSystem: true, onPickExisting: null, isAdmin: false });
    expect(screen.getByRole('heading', { name: 'Austausch' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Neuer Beitrag' })).not.toBeInTheDocument();
  });
});
