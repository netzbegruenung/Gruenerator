import { describe, expect, it, jest } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { type ReactNode } from 'react';

import { UploadSheet } from './UploadSheet';

// The sheet's gestures and insets need a device.
jest.mock('../common/BottomSheet', () => ({
  BottomSheet: ({ visible, children }: { visible: boolean; children: ReactNode }) =>
    visible ? children : null,
}));

const FILE = {
  uri: 'file:///cache/a.m4a',
  name: 'Fraktion.m4a',
  mimeType: 'audio/x-m4a',
  size: 2048,
  lastModified: 0,
};

describe('UploadSheet', () => {
  it('sends only once the consent is ticked', async () => {
    const onSend = jest.fn();
    await render(<UploadSheet file={FILE} onSend={onSend} onClose={() => {}} />);
    expect(screen.getByText('Fraktion.m4a')).toBeTruthy();

    await fireEvent.press(screen.getByText('Auswerten'));
    expect(onSend).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByRole('checkbox'));
    await fireEvent.press(screen.getByText('Auswerten'));
    expect(onSend).toHaveBeenCalledWith(FILE);
  });
});
