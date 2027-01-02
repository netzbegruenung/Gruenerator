import { SCHEDULE_POLL_COPY } from '@gruenerator/contracts';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import Datenschutz from '../../components/pages/greendesk/Datenschutz';
import Impressum from '../../components/pages/greendesk/Impressum';
import KITransparenz from '../../components/pages/greendesk/KITransparenz';
import Nutzungsbedingungen from '../../components/pages/greendesk/Nutzungsbedingungen';
import { useAllowedTools } from '../../config/adminToolsGate';
import { useCanSeeSites } from '../../config/sitesGate';
import { useAuthStore } from '../../stores/authStore';
import { axe, renderWithProviders, screen } from '../../test-utils';
import LoginPage from '../auth/pages/LoginPage';
import RegistrationPage from '../auth/pages/RegistrationPage';
import MeetingsPage from '../meetings/MeetingsPage';
import PollPage from '../meetings/termine/PollPage';
import { useEarlyAccess } from '../next/useEarlyAccess';
import { getRawTypesByGroup, RAW_TYPE_META } from '../notifications/notificationPreferenceMeta';

import GreendeskNotebooksPage from './GreendeskNotebooksPage';
import GreendeskStartPage from './GreendeskStartPage';

const signIn = vi.hoisted(() => vi.fn(() => Promise.resolve()));

vi.mock('../../config/instance', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  CURRENT_INSTANCE: 'greendesk-local',
}));
vi.mock('@gruenerator/shared/auth', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  GREENDESK_LOGIN_PROVIDER: { betterAuthProviderId: 'keycloak-greendesk' },
  signInWithProvider: signIn,
}));
vi.mock('../../hooks/useAuth', () => ({
  authStatusQueryOptions: { queryKey: ['authStatus'], queryFn: () => new Promise(() => {}) },
  useInstantAuth: () => ({ loading: false, isAuthenticated: false, setLoginIntent: vi.fn() }),
}));
vi.mock('../../components/common/LoginRequired/withAuthRequired', () => ({
  default: <T,>(component: T) => component,
}));
vi.mock('../profile/hooks/useProfileData', () => ({
  useNotebookCollections: () => ({ query: { data: [], isPending: false, isError: false } }),
}));
vi.mock('../notebook/hooks/useSharedNotebookCollections', () => ({
  useSharedNotebookCollections: () => ({ data: [] }),
}));

const PARTY =
  /gr(ü|ue)nerator|bündnis\s*90|\bdie grünen\b|\bgrüne[nrms]?\b|landesverb|sonnenblume|antragsgrün|wolke|gruenerator\.eu|#005538/i;

const PAGES = [
  ['start', GreendeskStartPage],
  ['login', LoginPage],
  ['registration', RegistrationPage],
  ['notebooks', GreendeskNotebooksPage],
  ['polls', MeetingsPage],
  ['poll', PollPage],
  ['imprint', Impressum],
  ['privacy', Datenschutz],
  ['terms', Nutzungsbedingungen],
  ['AI transparency', KITransparenz],
] as const;

beforeEach(() => signIn.mockClear());

describe('Greendesk pages', () => {
  it.each(PAGES)('%s shows no party word and has no axe violations', async (_name, Page) => {
    const route = Page === MeetingsPage ? '/meetings/termine' : '/';
    const { container } = renderWithProviders(<Page />, { route });
    expect(container.innerHTML).not.toMatch(PARTY);
    expect(await axe(container)).toHaveNoViolations();
  });
});

it('shows the polls as an area of their own, without the recordings', () => {
  useAuthStore.setState({ user: { id: 'u', is_admin: true } as never });
  renderWithProviders(<MeetingsPage />, { route: '/meetings/termine' });
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(SCHEDULE_POLL_COPY.plural);
  expect(screen.queryByText('Aufnahmen')).not.toBeInTheDocument();
  expect(screen.queryByRole('navigation', { name: 'Bereiche' })).not.toBeInTheDocument();
  useAuthStore.setState({ user: null });
});

it.each([true, false])('opens the polls and no other gated tool, admin: %s', (is_admin) => {
  const Probe = () => <p>{[...useAllowedTools().tools].join(' ')}</p>;
  useAuthStore.setState({ user: { id: 'u', is_admin } as never });
  renderWithProviders(<Probe />);
  expect(screen.getByText('terminumfragen')).toBeInTheDocument();
  useAuthStore.setState({ user: null });
});

it('offers no notifications about appointments, which it does not have', () => {
  const types = getRawTypesByGroup().flatMap((group) => group.types);
  expect(types).toContain('schedule_poll_answer');
  expect(types.filter((type) => type.startsWith('calendar_event_'))).toEqual([]);
});

it('offers no way into Sites, not even to an instance admin', () => {
  const Probe = () => <p>{useCanSeeSites() ? 'Sites' : 'no Sites'}</p>;
  useAuthStore.setState({ user: { id: 'u', is_admin: true } as never });
  renderWithProviders(<Probe />);
  expect(screen.getByText('no Sites')).toBeInTheDocument();
  useAuthStore.setState({ user: null });
});

it('never asks for early access, which only the Grünerator has', () => {
  const Probe = () => <p>{useEarlyAccess().fetchStatus}</p>;
  useAuthStore.setState({ user: { id: 'u' } as never });
  renderWithProviders(<Probe />);
  expect(screen.getByText('idle')).toBeInTheDocument();
  useAuthStore.setState({ user: null });
});

it('names no designs in the notification settings', () => {
  expect(RAW_TYPE_META.board_comment_added.description).toBe('Neue Kommentare auf Karten');
});

describe('Greendesk login and registration', () => {
  it.each([
    ['login', LoginPage, /^anmelden$/i],
    ['registration', RegistrationPage, /^konto erstellen$/i],
  ] as const)('%s shows one button and no country question', (route, Page, name) => {
    renderWithProviders(<Page />, { route: `/${route}` });
    expect(screen.getAllByRole('button')).toHaveLength(1);
    expect(screen.getByRole('button', { name })).toBeInTheDocument();
    expect(screen.queryByText(/deutschland|österreich/i)).not.toBeInTheDocument();
  });

  it('carries the invite target through registration', async () => {
    const { user } = renderWithProviders(<RegistrationPage />, {
      route: '/register?redirectTo=%2Fjoin-group%2Fabc',
    });
    await user.click(screen.getByRole('button', { name: /konto erstellen/i }));
    expect(signIn).toHaveBeenCalledWith(
      { betterAuthProviderId: 'keycloak-greendesk' },
      '/join-group/abc',
      expect.any(String)
    );
  });

  it.each([
    ['not_invited', 'Greendesk ist noch in der Testphase.'],
    ['unverified', 'Bitte bestätige zuerst deine E-Mail-Adresse.'],
  ])('explains the refusal %s', (code, text) => {
    renderWithProviders(<LoginPage />, { route: `/login?error=${code}` });
    expect(screen.getByRole('alert')).toHaveTextContent(text);
  });
});
