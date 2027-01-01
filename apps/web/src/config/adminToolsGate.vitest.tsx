import { type EarlyAccessEntry } from '@gruenerator/contracts';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { buildFeatureIndex } from '../features/global-search/featureIndex';
import { useAuthStore } from '../stores/authStore';
import { renderWithProviders, screen } from '../test-utils';

import { type GatedToolId, gatedToolOf, useTerminePath, withAdminToolGate } from './adminToolsGate';

const list = vi.hoisted(() => vi.fn<() => Promise<unknown>>());
vi.mock('@gruenerator/shared/api', async (original) => ({
  ...(await original<object>()),
  getContractsClient: () => ({ earlyAccess: { list } }),
}));

const NOT_FOUND = 'Seite nicht gefunden';
const signIn = (isAdmin: boolean) =>
  useAuthStore.setState({ user: { id: 'u', is_admin: isAdmin } as never });
const withEntries = (entries: EarlyAccessEntry[]) =>
  list.mockResolvedValue({ status: 200, body: { entries, offered: [] } });

function mount(...ids: [GatedToolId, ...GatedToolId[]]) {
  const Page = withAdminToolGate(() => <p>Inhalt von {useTerminePath() ?? 'nichts'}</p>, ...ids);
  return renderWithProviders(<Page />);
}

beforeEach(() => {
  list.mockReset();
  withEntries([]);
  signIn(false);
});

describe('admin tools gate', () => {
  it('shows the not-found page without a grant, but not before that is certain', async () => {
    let answer = (_: unknown) => {};
    list.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    mount('kalender');
    expect(screen.queryByText(NOT_FOUND)).toBeNull();
    answer({
      status: 200,
      body: { entries: [{ feature: 'kalender', status: 'requested' }], offered: ['kalender'] },
    });
    expect(await screen.findByText(NOT_FOUND)).toBeTruthy();
  });

  it('renders every page for instance admins without asking', () => {
    signIn(true);
    mount('parteitage');
    expect(screen.getByText('Inhalt von /meetings')).toBeTruthy();
    expect(list).not.toHaveBeenCalled();
  });

  it('opens exactly the tool that was unlocked', async () => {
    withEntries([{ feature: 'kalender', status: 'granted' }]);
    const { unmount } = mount('meetings', 'kalender');
    expect(await screen.findByText('Inhalt von /meetings/kalender')).toBeTruthy();
    unmount();
    mount('meetings');
    expect(await screen.findByText(NOT_FOUND)).toBeTruthy();
  });

  it('opens Parteitage and Grudels by the same answer', async () => {
    withEntries([{ feature: 'terminumfragen', status: 'granted' }]);
    const { unmount } = mount('terminumfragen');
    expect(await screen.findByText('Inhalt von /meetings/termine')).toBeTruthy();
    unmount();
    mount('parteitage');
    expect(await screen.findByText(NOT_FOUND)).toBeTruthy();
  });

  it('asks signed-out people to sign in, so the link in the mail works', () => {
    useAuthStore.setState({ user: null });
    mount('kalender');
    expect(screen.queryByText(NOT_FOUND)).toBeNull();
    expect(list).not.toHaveBeenCalled();
  });

  it('knows the tool of a path, the closest one if they are nested', () => {
    expect(gatedToolOf('/parteitage/ldk-nrw')).toBe('parteitage');
    expect(gatedToolOf('/studio/ki-schnitt')).toBe('studio-ki-schnitt');
    expect(gatedToolOf('/studio/ki-schnitt/radweg-a1b2c3')).toBe('studio-ki-schnitt');
    expect(gatedToolOf('/meetings/fraktion-a1b2c3')).toBe('meetings');
    expect(gatedToolOf('/meetings/termine/neu')).toBe('terminumfragen');
    expect(gatedToolOf('/meetings/kalender/mein')).toBe('kalender');
    expect(gatedToolOf('/wrapped/berlin')).toBeNull();
    expect(gatedToolOf('/studio/videoeditor')).toBeNull();
  });

  it('lists in the search only what the person may use', () => {
    const gatedPaths = (allowedTools?: ReadonlySet<GatedToolId>) =>
      buildFeatureIndex({ isAustrian: false, locale: 'de-DE', userAgents: [], allowedTools })
        .map((hit) => hit.path)
        .filter((path) => gatedToolOf(path));
    expect(gatedPaths()).toEqual([]);
    expect(gatedPaths(new Set(['kalender']))).toEqual(['/meetings/kalender']);
    expect(gatedPaths(new Set(['parteitage', 'studio-ki-schnitt']))).toEqual(
      expect.arrayContaining(['/parteitage', '/studio/ki-schnitt'])
    );
  });
});
