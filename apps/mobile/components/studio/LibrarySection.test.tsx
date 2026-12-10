/* eslint-disable import-x/order -- `@jest/globals` must stay the first import so
   babel-plugin-jest-hoist keeps it above the hoisted `jest.mock` factories
   (see components/chat/ConfirmActionCard.test.tsx). */
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { type MediathekItem } from '@gruenerator/contracts';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
// `mock`-prefixed, so babel-plugin-jest-hoist lets the factory below use it.
import * as mockReact from 'react';
import { type ReactNode } from 'react';
import { Alert } from 'react-native';

import { useMediathek } from '../../hooks/useMediathek';

import { LibrarySection } from './LibrarySection';

jest.mock('expo-router', () => {
  const mockRouter = { push: jest.fn(), replace: jest.fn(), back: jest.fn() };
  return { router: mockRouter, useRouter: () => mockRouter };
});
jest.mock('../../hooks/useMediathek', () => ({ useMediathek: jest.fn() }));
// Reanimated has no native module under jest; the placeholder is not under test.
jest.mock('../common/Skeleton', () => ({ SkeletonTiles: () => null }));
// The real sheet is a Modal; this one shows its content while visible and reports
// the dismissal once it hides, like the real one after its slide-out.
jest.mock('../common/BottomSheet', () => ({
  BottomSheet: ({
    visible,
    children,
    onDismissed,
  }: {
    visible: boolean;
    children: ReactNode;
    onDismissed?: () => void;
  }) => {
    const wasVisible = mockReact.useRef(visible);
    mockReact.useEffect(() => {
      if (wasVisible.current && !visible) onDismissed?.();
      wasVisible.current = visible;
    }, [visible, onDismissed]);
    return visible ? children : null;
  },
}));

type Library = ReturnType<typeof useMediathek>;
const mockUseMediathek = useMediathek as unknown as jest.MockedFunction<typeof useMediathek>;

// Boundary cast: only the fields the section reads.
const design = {
  kind: 'canvas',
  id: 'c1',
  title: 'Klimaplakat',
  date: '2026-12-01T10:00:00Z',
  href: '/studio/canvas/c1',
  format: 'story-portrait',
} as unknown as MediathekItem;
const upload = {
  kind: 'media',
  id: 'm1',
  title: 'Foto',
  createdAt: '2026-12-01T10:00:00Z',
  shareToken: 'tok',
  mediaType: 'image',
} as unknown as MediathekItem;

function library(items: MediathekItem[], overrides: Partial<Library> = {}): Library {
  return {
    items,
    hasMore: false,
    isLoading: false,
    isFetchingNextPage: false,
    isError: false,
    loadMore: jest.fn(),
    refetch: jest.fn(),
    remove: jest.fn(() => Promise.resolve(true)),
    duplicate: jest.fn(() => Promise.resolve(true)),
    rename: jest.fn(() => Promise.resolve(true)),
    ...overrides,
  } as unknown as Library;
}

beforeEach(() => {
  jest.clearAllMocks();
});

describe('LibrarySection', () => {
  it('labels a design by its format and opens it in the canvas viewer', async () => {
    mockUseMediathek.mockReturnValue(library([design]));
    await render(<LibrarySection search="" />);

    expect(screen.getByText(/Story ·/)).toBeTruthy();
    await fireEvent.press(screen.getByText('Klimaplakat'));
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/(fullscreen)/canvas-viewer',
      params: { id: 'c1', title: 'Klimaplakat' },
    });
  });

  it('offers duplicate and rename for designs only', async () => {
    mockUseMediathek.mockReturnValue(library([design, upload]));
    await render(<LibrarySection search="" />);
    const [designMenu, uploadMenu] = screen.getAllByLabelText('Weitere Optionen');

    await fireEvent.press(designMenu!);
    expect(screen.getByText('Duplizieren')).toBeTruthy();
    expect(screen.getByText('Umbenennen')).toBeTruthy();
    await fireEvent.press(screen.getByText('Duplizieren'));

    await fireEvent.press(uploadMenu!);
    expect(screen.queryByText('Duplizieren')).toBeNull();
    expect(screen.getByText('Löschen')).toBeTruthy();
  });

  it('duplicates once the menu has closed', async () => {
    const lib = library([design]);
    mockUseMediathek.mockReturnValue(lib);
    await render(<LibrarySection search="" />);

    await fireEvent.press(screen.getByLabelText('Weitere Optionen'));
    await fireEvent.press(screen.getByText('Duplizieren'));
    expect(lib.duplicate).toHaveBeenCalledWith('c1');
  });

  it('asks before moving an item to the Papierkorb', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const lib = library([upload]);
    mockUseMediathek.mockReturnValue(lib);
    await render(<LibrarySection search="" />);

    await fireEvent.press(screen.getByLabelText('Weitere Optionen'));
    await fireEvent.press(screen.getByText('Löschen'));
    expect(lib.remove).not.toHaveBeenCalled();
    expect(alert).toHaveBeenCalledWith(
      'Löschen?',
      expect.stringContaining('Papierkorb'),
      expect.any(Array)
    );

    const buttons = alert.mock.calls[0]![2] as { text: string; onPress?: () => void }[];
    buttons.find((b) => b.text === 'Löschen')!.onPress!();
    expect(lib.remove).toHaveBeenCalledWith(upload);
  });

  it('shows the format filter only for designs', async () => {
    mockUseMediathek.mockReturnValue(library([]));
    await render(<LibrarySection search="" />);

    expect(screen.queryByText('Alle Formate')).toBeNull();
    await fireEvent.press(screen.getByText('Designs'));
    expect(screen.getByText('Alle Formate')).toBeTruthy();
    expect(mockUseMediathek).toHaveBeenLastCalledWith({ typ: 'design', search: '', format: null });
  });

  it('opens on two rows and shows the rest on „Mehr anzeigen"', async () => {
    const designs = Array.from(
      { length: 12 },
      (_, i) => ({ ...design, id: `c${i}`, title: `Design ${i}` }) as MediathekItem
    );
    mockUseMediathek.mockReturnValue(library(designs));
    await render(<LibrarySection search="" />);

    expect(screen.getAllByText(/^Design \d+$/).length).toBeLessThan(12);
    await fireEvent.press(screen.getByText('Mehr anzeigen'));
    expect(screen.getAllByText(/^Design \d+$/)).toHaveLength(12);
    expect(screen.queryByText('Mehr anzeigen')).toBeNull();
  });

  it('says so when a search finds nothing', async () => {
    mockUseMediathek.mockReturnValue(library([]));
    await render(<LibrarySection search="xyz" />);
    expect(screen.getByText('Nichts gefunden')).toBeTruthy();
  });
});
