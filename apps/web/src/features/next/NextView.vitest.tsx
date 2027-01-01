import { screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { axe, renderWithProviders } from '../../test-utils';

import { NEXT_FEATURES } from './nextFeatures';
import NextView from './NextView';
import { flyBoth } from './scene/flight';

vi.mock('./scene/flight', () => ({
  flyBoth: vi.fn(),
  flyBike: vi.fn(),
  flyShip: vi.fn(),
  isMotionReduced: () => true,
}));

type Props = Partial<Parameters<typeof NextView>[0]>;
const show = (props: Props = {}) => {
  const onRequest = vi.fn(props.onRequest ?? (() => Promise.resolve()));
  const view = (over: Props) => (
    <NextView
      features={NEXT_FEATURES}
      requested={[]}
      granted={[]}
      {...over}
      onRequest={onRequest}
    />
  );
  const result = renderWithProviders(view(props));
  return { ...result, onRequest, update: (over: Props) => result.rerender(view(over)) };
};
const submit = () => screen.getByRole('button', { name: 'Vorabzugang anfragen' });

beforeEach(() => vi.clearAllMocks());

describe('NextView', () => {
  it('starts with nothing selected and nothing to submit', async () => {
    const { container } = show();
    for (const { title } of NEXT_FEATURES) {
      expect(screen.getByRole('button', { name: new RegExp(title) })).toHaveAttribute(
        'aria-pressed',
        'false'
      );
    }
    expect(submit()).toBeDisabled();
    expect(await axe(container)).toHaveNoViolations();
  });

  it('sends the whole selection and confirms it', async () => {
    const { user, onRequest, update } = show();
    await user.click(screen.getByRole('button', { name: /Kalender/ }));
    await user.click(screen.getByRole('button', { name: /KI-Schnitt/ }));
    await user.click(submit());
    expect(onRequest).toHaveBeenCalledWith(['studio-ki-schnitt', 'kalender']);
    update({ requested: ['studio-ki-schnitt', 'kalender'] });
    expect(screen.getByRole('status')).toHaveTextContent('Du bist auf der Liste.');
    expect(flyBoth).toHaveBeenCalledOnce();
  });

  it('keeps the selection and says so when saving fails', async () => {
    const { user } = show({ onRequest: () => Promise.reject(new Error('offline')) });
    await user.click(screen.getByRole('button', { name: /Kalender/ }));
    await user.click(submit());
    expect(screen.getByText(/Das hat nicht geklappt/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Kalender/ })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    expect(submit()).toBeEnabled();
    expect(flyBoth).not.toHaveBeenCalled();
  });

  it('lets people take their request back', async () => {
    const { user, onRequest, update } = show({ requested: ['kalender'] });
    await user.click(screen.getByRole('button', { name: 'Auswahl ändern' }));
    await user.click(screen.getByRole('button', { name: /Kalender/ }));
    await user.click(screen.getByRole('button', { name: 'Anfrage zurückziehen' }));
    expect(onRequest).toHaveBeenCalledWith([]);
    update({ requested: [] });
    expect(screen.getByRole('status')).toHaveTextContent('Deine Anfrage ist zurückgezogen.');
    expect(flyBoth).not.toHaveBeenCalled();
  });

  it('says so when nothing is offered', () => {
    show({ features: [] });
    expect(screen.getByText(/nichts zum Vorabtesten/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Vorabzugang anfragen' })).not.toBeInTheDocument();
  });

  it('opens what is unlocked instead of toggling it', async () => {
    const { container } = show({ granted: ['kalender'] });
    const tile = screen.getByRole('link', { name: /Kalender/ });
    expect(tile).toHaveTextContent('Freigeschaltet');
    expect(tile).toHaveAttribute('href', '/meetings/kalender');
    expect(await axe(container)).toHaveNoViolations();
  });
});
