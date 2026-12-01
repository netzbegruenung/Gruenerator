import { renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const toast = { error: vi.fn() };
vi.mock('sonner', () => ({ toast }));

import { useArtifactPanelExportCommand } from './useArtifactPanelExportCommand';

const message = (
  data: unknown,
  origin = window.location.origin,
  source: MessageEventSource | null = window.parent
) => window.dispatchEvent(new MessageEvent('message', { data, origin, source }));
const xlsx = { source: 'gruenerator-artifact-panel', command: 'export', format: 'xlsx' };

afterEach(() => vi.clearAllMocks());

describe('useArtifactPanelExportCommand', () => {
  it('runs the handler for a valid same-origin command', async () => {
    const run = vi.fn();
    renderHook(() => useArtifactPanelExportCommand(true, { xlsx: run }));
    message(xlsx);
    await vi.waitFor(() => expect(run).toHaveBeenCalledOnce());
  });

  it('ignores a command from a foreign origin', async () => {
    const run = vi.fn();
    renderHook(() => useArtifactPanelExportCommand(true, { xlsx: run }));
    message(xlsx, 'https://evil.example');
    await new Promise((r) => setTimeout(r, 20));
    expect(run).not.toHaveBeenCalled();
  });

  it('ignores a command that did not come from the parent window', async () => {
    const run = vi.fn();
    renderHook(() => useArtifactPanelExportCommand(true, { xlsx: run }));
    message(xlsx, window.location.origin, null);
    await new Promise((r) => setTimeout(r, 20));
    expect(run).not.toHaveBeenCalled();
  });

  it('toasts „Export noch nicht möglich“ while the editor is not ready', async () => {
    renderHook(() => useArtifactPanelExportCommand(true, { xlsx: null }));
    message(xlsx);
    await vi.waitFor(() => expect(toast.error).toHaveBeenCalledWith('Export noch nicht möglich'));
  });

  it('ignores formats the editor does not own and does nothing when disabled', async () => {
    const run = vi.fn();
    renderHook(() => useArtifactPanelExportCommand(true, { docx: run }));
    message(xlsx);
    renderHook(() => useArtifactPanelExportCommand(false, { xlsx: run }));
    message(xlsx);
    await new Promise((r) => setTimeout(r, 20));
    expect(run).not.toHaveBeenCalled();
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('calls onRefreshMeta for refresh_meta, only from the parent', async () => {
    const refresh = vi.fn();
    renderHook(() => useArtifactPanelExportCommand(true, {}, refresh));
    const cmd = { source: 'gruenerator-artifact-panel', command: 'refresh_meta' };
    message(cmd, window.location.origin, null);
    message(cmd, 'https://evil.example');
    await new Promise((r) => setTimeout(r, 20));
    expect(refresh).not.toHaveBeenCalled();
    message(cmd);
    await vi.waitFor(() => expect(refresh).toHaveBeenCalledOnce());
  });

  it('hands highlight_passages to onHighlightPassages, only from the parent', async () => {
    const highlight = vi.fn();
    renderHook(() => useArtifactPanelExportCommand(true, {}, undefined, highlight));
    const cmd = {
      source: 'gruenerator-artifact-panel',
      command: 'highlight_passages',
      passages: ['Er wächst stark.'],
    };
    message(cmd, 'https://evil.example');
    message(cmd, window.location.origin, null);
    await new Promise((r) => setTimeout(r, 20));
    expect(highlight).not.toHaveBeenCalled();
    message(cmd);
    await vi.waitFor(() => expect(highlight).toHaveBeenCalledWith(['Er wächst stark.']));
  });
});
