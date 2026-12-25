import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { renderHook } from '@testing-library/react-native';
import { usePreventRemove } from 'expo-router';
import { Alert } from 'react-native';

import { useDiscardGuard } from './useDiscardGuard';

jest.mock('expo-router', () => ({ usePreventRemove: jest.fn() }));

type Handler = (e: { repeat: () => void }) => void;
const mockPrevent = usePreventRemove as unknown as jest.Mock<(on: boolean, h: Handler) => void>;
const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});

const lastHandler = () => mockPrevent.mock.calls.at(-1)![1];

describe('useDiscardGuard', () => {
  beforeEach(() => {
    mockPrevent.mockClear();
    alertSpy.mockClear();
  });

  it('passes dirty through as the prevent flag', async () => {
    await renderHook(() => useDiscardGuard(true));
    expect(mockPrevent.mock.calls.at(-1)![0]).toBe(true);
  });

  const ask = async (choice: 'cancel' | 'destructive') => {
    await renderHook(() => useDiscardGuard(true));
    const repeat = jest.fn();
    lastHandler()({ repeat });
    expect(alertSpy).toHaveBeenCalledTimes(1);
    expect(repeat).not.toHaveBeenCalled();
    alertSpy.mock.calls[0][2]!.find((b) => b.style === choice)!.onPress?.();
    await Promise.resolve();
    return repeat;
  };

  it('stays on "Weiter bearbeiten"', async () => {
    expect(await ask('cancel')).not.toHaveBeenCalled();
  });

  it('leaves on "Verwerfen"', async () => {
    expect(await ask('destructive')).toHaveBeenCalledTimes(1);
  });

  it("asks through a screen's own confirmation when given one", async () => {
    const confirm = jest.fn(() => Promise.resolve(true));
    await renderHook(() => useDiscardGuard(true, confirm));
    const repeat = jest.fn();
    lastHandler()({ repeat });
    await Promise.resolve();
    expect(alertSpy).not.toHaveBeenCalled();
    expect(repeat).toHaveBeenCalledTimes(1);
  });

  it('lets a released screen leave without asking', async () => {
    const { result } = await renderHook(() => useDiscardGuard(true));
    result.current();
    const repeat = jest.fn();
    lastHandler()({ repeat });
    expect(alertSpy).not.toHaveBeenCalled();
    expect(repeat).toHaveBeenCalledTimes(1);
  });
});
