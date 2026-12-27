import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { View as MockView } from 'react-native';

import { ModelButton } from './ModelButton';
import { ModelSheet } from './ModelSheet';

jest.mock('react-native-reanimated', () => ({
  __esModule: true,
  default: { View: MockView },
  Easing: { bezier: () => undefined, in: () => undefined, quad: undefined },
  useSharedValue: (v: unknown) => ({ get: () => v, set: () => {} }),
  useAnimatedStyle: () => ({}),
  withDelay: (_ms: number, v: unknown) => v,
  withTiming: (v: unknown) => v,
}));
jest.mock('../common/ComposerShell', () => ({ COMPOSER_PRESSED: {} }));
jest.mock('../common/BottomSheet', () => ({
  BottomSheet: ({ visible, children }: { visible: boolean; children: unknown }) =>
    visible ? children : null,
}));
jest.mock('../../hooks/useAccessibilityPreferences', () => ({ useReduceMotion: () => false }));

const mockAnimals = [
  { id: 'fuchs', modelId: 'auto', name: 'Ausgewogen', figure: 'fuchs', paw: '#8a4a24' },
  { id: 'hase', modelId: 'speed', name: 'Speed', figure: 'hase', paw: '#c39a62' },
  { id: 'panda', modelId: 'panda', name: 'Panda', figure: null, paw: null },
];
const mockLevels = [
  { value: 'off', label: 'Kurz' },
  { value: 'auto', label: 'Automatisch' },
  { value: 'on', label: 'Gründlich' },
  { value: 'max', label: 'Maximal' },
];
jest.mock('@gruenerator/chat', () => ({
  animalSvgXml: () => '<svg viewBox="0 0 120 120"></svg>',
  REASONING_LEVELS: [
    { value: 'off', label: 'Kurz' },
    { value: 'auto', label: 'Automatisch' },
    { value: 'on', label: 'Gründlich' },
    { value: 'max', label: 'Maximal' },
  ],
}));

const mockSelect = jest.fn();
const mockSave = jest.fn();
const mockClose = jest.fn();
let mockChoice: Record<string, unknown>;
jest.mock('../../hooks/useModelChoice', () => ({ useModelChoice: () => mockChoice }));

beforeEach(() => {
  jest.clearAllMocks();
  mockChoice = {
    animals: mockAnimals,
    active: mockAnimals[0],
    setSelectedModel: mockSelect,
    reasoning: { key: 'auto:gemma', level: mockLevels[1], levels: mockLevels.slice(0, 3) },
    saveReasoning: mockSave,
  };
});

const renderSheet = () => render(<ModelSheet visible onClose={mockClose} onDismissed={() => {}} />);

describe('ModelSheet', () => {
  it('picks a model and stays open', async () => {
    await renderSheet();
    await fireEvent.press(screen.getByRole('radio', { name: 'Speed' }));
    expect(mockSelect).toHaveBeenCalledWith('speed');
    expect(mockClose).not.toHaveBeenCalled();
  });

  it('saves the picked level under the key of the selected model', async () => {
    await renderSheet();
    await fireEvent.press(screen.getByText('Kurz'));
    expect(mockSave).toHaveBeenCalledWith('auto:gemma', 'off');
    expect(mockClose).not.toHaveBeenCalled();
  });

  it('locks the levels of a model that never thinks', async () => {
    mockChoice = {
      ...mockChoice,
      active: mockAnimals[1],
      reasoning: { key: 'speed:x', level: null, levels: [] },
    };
    await renderSheet();
    expect(screen.getByText(/Aus bei\s+Speed/)).toBeTruthy();
    expect(screen.queryByText('Maximal')).toBeNull();
    await fireEvent.press(screen.getByText('Kurz'));
    expect(mockSave).not.toHaveBeenCalled();
  });

  it('shortens „Automatisch“ on screen once there are four levels', async () => {
    mockChoice = {
      ...mockChoice,
      reasoning: { key: 'ultra:x', level: mockLevels[3], levels: mockLevels },
    };
    await renderSheet();
    expect(screen.getByText('Auto')).toBeTruthy();
    expect(screen.getByText('Maximal')).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'Automatisch' })).toBeTruthy();
  });
});

describe('ModelButton', () => {
  const renderButton = () => render(<ModelButton expanded onPress={() => {}} />);

  it('says „Automatisch“ to a screen reader only', async () => {
    await renderButton();
    expect(
      screen.getByRole('button', { name: 'Modell Ausgewogen, Nachdenken Automatisch' })
    ).toBeTruthy();
    expect(screen.queryByText(/Automatisch/)).toBeNull();
  });

  it('shows any other level', async () => {
    mockChoice = {
      ...mockChoice,
      reasoning: { key: 'x', level: mockLevels[2], levels: mockLevels },
    };
    await renderButton();
    expect(screen.getByText(/Gründlich/)).toBeTruthy();
  });

  it('names only the model until the settings are loaded', async () => {
    mockChoice = { ...mockChoice, reasoning: null };
    await renderButton();
    expect(screen.getByRole('button', { name: 'Modell Ausgewogen' })).toBeTruthy();
  });
});
