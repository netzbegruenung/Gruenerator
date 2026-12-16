import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import * as MediaLibrary from 'expo-media-library';
import { Alert, type AlertButton, Linking } from 'react-native';

import { shareBytesAsFile } from '../share';

import { receiveDownload } from './receiveDownload';

jest.mock('expo-media-library', () => ({
  requestPermissionsAsync: jest.fn(async () => ({ status: 'denied' })),
  Asset: { create: jest.fn() },
}));
jest.mock('expo-file-system', () => ({
  Paths: { cache: 'file:///cache' },
  File: jest.fn().mockImplementation((_dir: unknown, name: unknown) => ({
    uri: `file:///cache/${String(name)}`,
    writeSync: () => {},
    delete: () => {},
  })),
}));
jest.mock('../share', () => ({
  base64ToBytes: () => new Uint8Array([1]),
  shareBytesAsFile: jest.fn(async () => undefined),
}));
jest.mock('../shareCache', () => ({
  writeShareFile: (_bytes: unknown, name: string) => ({ uri: `file:///cache/${name}` }),
}));

const message = {
  type: 'DOWNLOAD_FILE',
  filename: 'sharepic.png',
  mime: 'image/png',
  data: 'AAAA',
} as Parameters<typeof receiveDownload>[0];

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('receiveDownload', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  // GlitchTip MOBILE-I/J: the share sheet opened while the permission alert was
  // still up, found no view controller on iOS and failed — a second „Fehler“
  // alert on top of the first, three times, then the app hung.
  it('opens the share sheet only after the declined-permission alert is closed', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const done = receiveDownload(message);
    await flush();

    expect(MediaLibrary.requestPermissionsAsync).toHaveBeenCalled();
    expect(alert).toHaveBeenCalledTimes(1);
    expect(alert.mock.calls[0]?.[0]).toBe('Galerie-Berechtigung');
    expect(shareBytesAsFile).not.toHaveBeenCalled();

    const buttons = alert.mock.calls[0]?.[2] as AlertButton[];
    buttons[0]?.onPress?.();
    await done;

    expect(shareBytesAsFile).toHaveBeenCalledTimes(1);
    expect(alert).toHaveBeenCalledTimes(1);
  });

  // Denied once, iOS never asks again; without a way to Settings every tap was
  // the same notice. Going there leaves the app — no share sheet behind it.
  it('opens Settings from the declined-permission alert and skips the share sheet', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const openSettings = jest.spyOn(Linking, 'openSettings').mockResolvedValue(undefined);
    const done = receiveDownload(message);
    await flush();

    const buttons = alert.mock.calls[0]?.[2] as AlertButton[];
    expect(buttons.map((button) => button.text)).toEqual(['OK', 'Einstellungen öffnen']);
    buttons[1]?.onPress?.();
    await done;

    expect(openSettings).toHaveBeenCalledTimes(1);
    expect(shareBytesAsFile).not.toHaveBeenCalled();
  });
});
