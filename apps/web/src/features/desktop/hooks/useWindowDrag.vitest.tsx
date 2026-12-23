import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { fireEvent, renderWithProviders, screen, waitFor } from '../../../test-utils';

import { useWindowDrag } from './useWindowDrag';

const { startDragging, toggleMaximizeWindow } = vi.hoisted(() => ({
  startDragging: vi.fn(() => Promise.resolve()),
  toggleMaximizeWindow: vi.fn(() => Promise.resolve()),
}));
vi.mock('../../../utils/tauriWindow', () => ({
  getSafeCurrentWindow: () => Promise.resolve({ startDragging }),
  toggleMaximizeWindow,
}));

function Page() {
  useWindowDrag();
  return (
    <>
      <h1>Titel</h1>
      <button type="button">Knopf</button>
      <div role="tablist" aria-label="Tabs" />
    </>
  );
}

beforeEach(() => {
  vi.stubGlobal('__TAURI__', {});
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Macintosh; Intel Mac OS X');
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  startDragging.mockClear();
});

it('moves the window at its top edge, but leaves controls and the page alone', async () => {
  renderWithProviders(<Page />);
  fireEvent.mouseDown(screen.getByRole('button'), { clientY: 10 });
  fireEvent.mouseDown(screen.getByRole('heading'), { clientY: 200 });
  await Promise.resolve();
  expect(startDragging).not.toHaveBeenCalled();
  fireEvent.mouseDown(screen.getByRole('heading'), { clientY: 10 });
  fireEvent.mouseDown(screen.getByRole('tablist'), { clientY: 10 });
  await waitFor(() => expect(startDragging).toHaveBeenCalledTimes(2));
});

it('zooms the window on a double click', () => {
  renderWithProviders(<Page />);
  fireEvent.mouseDown(screen.getByRole('heading'), { clientY: 10, detail: 2 });
  expect(toggleMaximizeWindow).toHaveBeenCalledOnce();
});
