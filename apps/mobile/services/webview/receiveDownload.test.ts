import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import * as MediaLibrary from 'expo-media-library';
import { Alert, type AlertButton } from 'react-native';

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
});
