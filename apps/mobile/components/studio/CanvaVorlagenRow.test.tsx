import { type MarketplaceItemOf } from '@gruenerator/contracts';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { Linking } from 'react-native';

import { CanvaVorlagenRow } from './VorlagenShelves';

const mockCanva = jest.fn<() => { data: MarketplaceItemOf<'template'>[] }>();

jest.mock('expo-router', () => {
  const mockRouter = { push: jest.fn() };
  return { router: mockRouter, useRouter: () => mockRouter };
});
jest.mock('@gruenerator/shared/marketplace', () => ({
  ...jest.requireActual<object>('@gruenerator/shared/marketplace'),
  useCanvaVorlagen: () => mockCanva(),
}));
jest.mock('../../services/vorlagen', () => ({
  vorlageImageUri: ({ url }: { url: string | null }) => url,
}));
jest.mock('../../hooks/useSharepicVorlagen', () => ({}));
jest.mock('../vorlagen/SharepicVorlageSheet', () => ({ SharepicVorlageSheet: () => null }));

// Boundary cast: only the fields the row reads.
const vorlagen = (...items: object[]) =>
  mockCanva.mockReturnValue({ data: items as MarketplaceItemOf<'template'>[] });

const plakat = {
  kind: 'template',
  ref: 'tpl-1',
  title: 'Plakat Canva',
  thumbnailUrl: null,
  template: { thumbUrl: null, templateType: 'canva', externalUrl: 'https://canva.com/tpl-1' },
};

beforeEach(() => {
  jest.clearAllMocks();
});

describe('CanvaVorlagenRow', () => {
  it('opens a Vorlage at its Canva link', async () => {
    const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue();
    vorlagen(plakat);
    await render(<CanvaVorlagenRow />);

    // Without a preview the card shows its title.
    expect(screen.getByText('Plakat Canva')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Plakat Canva' }));
    expect(openURL).toHaveBeenCalledWith('https://canva.com/tpl-1');
  });

  it('shows nothing without Canva Vorlagen', async () => {
    vorlagen();
    await render(<CanvaVorlagenRow />);
    expect(screen.queryByText('Oder lieber mit Canva?')).toBeNull();
  });
});
