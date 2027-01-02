import { act, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { axe, renderWithProviders, screen, waitFor } from '../../../test-utils';
import { NEW_FEATURES, visibleNewFeatures } from '../newFeatures';

import { NewFeaturesMenu } from './NewFeaturesMenu';

const setText = vi.hoisted(() => vi.fn());
const send = vi.hoisted(() => vi.fn());
const canSeeSites = vi.hoisted(() => ({ value: true }));
const reduced = { value: false };

vi.mock('@assistant-ui/react', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useAui: () => ({ composer: { setText, send } }),
}));
vi.mock('../../../config/sitesGate', () => ({ useCanSeeSites: () => canSeeSites.value }));

const DAY = new Date(2027, 0, 5, 12);
const TURN_MS = 5_000;
/** Both steps of a turn: each timer is only set once the one before has rendered. */
const nextTurn = () => {
  act(() => void vi.advanceTimersByTime(TURN_MS - 400));
  act(() => void vi.advanceTimersByTime(400));
};
const lead = () => screen.getByRole('button', { name: /^Neu:/ });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: DAY });
  setText.mockReset();
  send.mockReset();
  canSeeSites.value = true;
  reduced.value = false;
  vi.stubGlobal('matchMedia', () => ({
    matches: reduced.value,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('visibleNewFeatures', () => {
  const ids = (viewer: Partial<Parameters<typeof visibleNewFeatures>[1]>) =>
    visibleNewFeatures(NEW_FEATURES, {
      today: '2027-01-05',
      locale: 'de-DE',
      canSeeSites: true,
      ...viewer,
    }).map((f) => f.id);

  it('puts the newest first', () => {
    const since = visibleNewFeatures([...NEW_FEATURES].reverse(), {
      today: '2027-01-05',
      locale: 'de-DE',
      canSeeSites: true,
    }).map((f) => f.since);
    expect(since).toEqual([...since].sort().reverse());
  });

  it('shows an entry up to and including its last day', () => {
    const { id, until } = NEW_FEATURES[0];
    expect(ids({ today: until })).toContain(id);
    expect(ids({ today: '2099-01-01' })).toEqual([]);
  });

  it('keeps websites from people without the unlock', () => {
    expect(ids({ canSeeSites: false })).not.toContain('website');
  });

  it('keeps the German travel expense form from Austria', () => {
    expect(ids({ locale: 'de-AT' })).not.toContain('reisekosten');
  });
});

describe('NewFeaturesMenu', () => {
  it('puts the visible prompt into the composer without sending', async () => {
    const { user } = renderWithProviders(<NewFeaturesMenu />);
    await user.click(lead());
    expect(setText).toHaveBeenCalledWith('Erstelle eine neue Website');
    expect(send).not.toHaveBeenCalled();
  });

  it('lists all features and fills the composer with the picked one', async () => {
    const { user } = renderWithProviders(<NewFeaturesMenu />);
    await user.click(screen.getByRole('button', { name: 'Alle neuen Features' }));
    await user.click(
      await screen.findByRole('menuitem', { name: 'Was ist heute politisch wichtig?' })
    );
    expect(setText).toHaveBeenCalledWith('Was ist heute politisch wichtig?');
    expect(send).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument());
  });

  it('renders nothing once every feature has expired', () => {
    vi.setSystemTime(new Date(2099, 0, 1));
    const { container } = render(<NewFeaturesMenu />);
    expect(container).toBeEmptyDOMElement();
  });

  it('has no axe violations, closed or open', async () => {
    const { user, container } = renderWithProviders(<NewFeaturesMenu />);
    expect(await axe(container)).toHaveNoViolations();
    await user.click(screen.getByRole('button', { name: 'Alle neuen Features' }));
    expect(await axe(await screen.findByRole('menu'))).toHaveNoViolations();
  });
});

describe('NewFeaturesMenu rotation', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: DAY });
  });

  it('moves on to the next feature and starts over after the last', () => {
    render(<NewFeaturesMenu />);
    expect(lead()).toHaveAttribute('title', NEW_FEATURES[0].prompt);
    nextTurn();
    expect(lead()).toHaveAttribute('title', NEW_FEATURES[1].prompt);
    for (let i = 1; i < NEW_FEATURES.length; i++) nextTurn();
    expect(lead()).toHaveAttribute('title', NEW_FEATURES[0].prompt);
  });

  it('stands still under the mouse and with keyboard focus', () => {
    render(<NewFeaturesMenu />);
    const first = lead();
    fireEvent.pointerEnter(first, { pointerType: 'mouse' });
    nextTurn();
    expect(lead()).toHaveAttribute('title', NEW_FEATURES[0].prompt);
    fireEvent.pointerLeave(first);
    act(() => first.focus());
    nextTurn();
    expect(lead()).toHaveAttribute('title', NEW_FEATURES[0].prompt);
    act(() => first.blur());
    nextTurn();
    expect(lead()).toHaveAttribute('title', NEW_FEATURES[1].prompt);
  });

  it('never moves with reduced motion', () => {
    reduced.value = true;
    render(<NewFeaturesMenu />);
    nextTurn();
    expect(lead()).toHaveAttribute('title', NEW_FEATURES[0].prompt);
  });

  it('can be stopped from the menu', () => {
    render(<NewFeaturesMenu />);
    const arrow = screen.getByRole('button', { name: 'Alle neuen Features' });
    fireEvent.keyDown(arrow, { key: 'Enter' });
    fireEvent.click(screen.getByRole('menuitem', { name: 'Anhalten' }));
    expect(screen.getByRole('menuitem', { name: 'Weiterlaufen' })).toBeInTheDocument();
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
    act(() => (document.activeElement as HTMLElement | null)?.blur());
    nextTurn();
    expect(lead()).toHaveAttribute('title', NEW_FEATURES[0].prompt);
  });
});
